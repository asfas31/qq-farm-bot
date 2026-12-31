/**
 * 爆单计划活动插件 - 协议客户端 + 服务 + 自动化（worker 侧）。
 * 2026-12-28 HAR 实证：ActivityService.List{scene:3} 回包含本活动
 * （组 2026123000 / 子活动 2026123001，body 字段 122）。
 * 轨道1=免费、轨道2=进阶付费（绝不购买/领取付费轨）；档位 status
 * 1 未达成、2 可领取、3 已领取。cmd101/field202{{1:{{1:1,2:3}}}} 领每日
 * 任务积分（HAR 实证积分 0→600），cmd76/field200{id:0} 一键领免费档。
 */
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const GROUP_ID = 2026123000;
const CHILD_ID = 2026123001;
const BODY_FIELD = 'battle_pass';
const WINDOW_START = 1798387200;
const WINDOW_END = 1799596799;
const CHECK_INTERVAL_MS = 10 * 60 * 1000;
const INITIAL_DELAY_MS = 200_000;

function num(v) { const n = Number(v && typeof v.toNumber === 'function' ? v.toNumber() : v); return Number.isFinite(n) ? n : 0; }
function toPlain(value) {
    if (value == null || Buffer.isBuffer(value)) return value;
    if (value instanceof Uint8Array) return Buffer.from(value);
    if (typeof value === 'object' && typeof value.toNumber === 'function') return num(value);
    if (Array.isArray(value)) return value.map(toPlain);
    if (typeof value === 'object') { const out = {}; for (const k of Object.keys(value)) out[k] = toPlain(value[k]); return out; }
    return value;
}
let cachedRoot = null;
function loadRoot(protoDir) {
    if (cachedRoot) return cachedRoot;
    const protobuf = require('protobufjs');
    const root = new protobuf.Root();
    root.loadSync([path.join(protoDir, 'activity.proto')], { keepCase: true });
    root.resolveAll(); cachedRoot = root; return root;
}
function defaultSendMsg() {
    try { const n = require('../../src/utils/network'); if (n && n.sendMsgAsync) return n.sendMsgAsync; } catch {}
    return null;
}
function itemText(item) { return item && item.id ? `${item.id}×${item.count || 1}` : ''; }

function createClient(options = {}) {
    const root = loadRoot(options.protoDir || path.join(__dirname, 'proto'));
    const sendMsg = options.sendMsg || defaultSendMsg();
    const lookup = (n) => root.lookupType(n);
    async function call(method, reqName, payload, replyName) {
        if (!sendMsg) throw new Error('爆单计划插件未接通宿主连接');
        const req = lookup(reqName);
        const body = Buffer.from(req.encode(req.create(payload)).finish());
        const { body: replyBody } = await sendMsg('gamepb.activitypb.ActivityService', method, body, 20000);
        if (!replyBody || !replyBody.length) return {};
        return toPlain(lookup(replyName).decode(replyBody));
    }
    return {
        list: () => call('List', 'gamepb.activitypb.ListRequest', { scene: 3 }, 'gamepb.activitypb.ListReply'),
        operate: (cmd, params) => call('Operate', 'gamepb.activitypb.OperateRequest',
            { id: CHILD_ID, cmd, ...params }, 'gamepb.activitypb.OperateReply'),
    };
}

function findChild(reply) {
    for (const group of (reply && reply.groups) || []) {
        if (num(group.info && group.info.id) !== GROUP_ID) continue;
        for (const child of group.children || []) {
            if (num(child.info && child.info.id) === CHILD_ID) return child;
        }
        return group.children && group.children[0] || null;
    }
    return null;
}
function bodyOf(node) { return (node && node[BODY_FIELD]) || null; }


function project(child) {
    const body = bodyOf(child) || {};
    const tracks = (body.tracks || []).map(track => ({
        id: num(track.id),
        tiers: (track.tiers || []).map(t => ({
            id: num(t.id), threshold: num(t.condition && t.condition.threshold),
            status: num(t.status), reward: itemText(t.reward),
        })),
    }));
    const free = tracks.find(t => t.id === 1) || { tiers: [] };
    return {
        available: true, name: '爆单计划', groupId: GROUP_ID, childId: CHILD_ID,
        points: num(body.points), level: num(body.level), tracks,
        dailyTaskCount: (body.daily_tasks || []).length,
        claimableFree: free.tiers.filter(t => t.status === 2).length,
        endTime: num(child.info && child.info.end_time),
    };
}


function createService(options = {}) {
    const client = options.client || createClient(options);
    const log = options.log || (() => {});
    let dailyClaimCooldownUntil = 0;
    async function getState() {
        const child = findChild(await client.list());
        if (!child) return { available: false, name: '爆单计划', groupId: GROUP_ID, childId: CHILD_ID };
        return project(child);
    }

    async function runTick(automation) {
        const actions = [];
        if (automation && automation.baodan_jihua_auto_claim === false) return { actions };
        let state = await getState();
        if (!state.available) return { actions };
        // 每日任务积分：HAR 实证 cmd101 后积分与可领档位更新；无可领时
        // 服务端会报 1034005（活动参数错误），失败不阻断免费档领取，并冷却 6 小时避免每轮刷错误日志。
        if (Date.now() >= dailyClaimCooldownUntil) {
            try {
                const reply = await client.operate(101, { pass_daily_claim: { inner: { id: 1, count: 3 } } });
                const child = reply.node && num(reply.node.info && reply.node.info.id) === CHILD_ID ? reply.node : null;
                if (child) {
                    const next = project(child);
                    if (next.points > state.points) actions.push(`爆单计划领取每日任务积分 ${state.points}→${next.points}`);
                    state = next;
                }
                dailyClaimCooldownUntil = 0;
            } catch (e) {
                const text = String(e.message || e || '');
                if (text.includes('1034005') || text.includes('活动参数错误')) {
                    dailyClaimCooldownUntil = Date.now() + 6 * 60 * 60 * 1000;
                    log('爆单计划每日积分暂不可领（1034005），6 小时后再试');
                } else {
                    log(`爆单计划每日积分领取未执行：${text}`);
                }
            }
        }
        if (state.claimableFree > 0) {
            const reply = await client.operate(76, { pass_claim: { id: 0 } });
            const rewards = ((reply.pass_claim_result || {}).rewards || []).map(itemText).filter(Boolean);
            actions.push(`爆单计划领取免费档奖励${rewards.length ? ' ' + rewards.join('、') : ''}`);
            const child = reply.node && num(reply.node.info && reply.node.info.id) === CHILD_ID ? reply.node : null;
            if (child) state = project(child);
        }
        if (actions.length) log(actions.join('；'));
        return { actions, state };
    }

    return { getState, runTick, client };
}

function createAutomation(ctx) {
    const getAutomation = typeof ctx.getAutomation === 'function' ? ctx.getAutomation : () => ({});
    const log = (msg) => { if (ctx && ctx.log) ctx.log('baodan-jihua', msg); };
    let service = null;
    const getService = () => service || (service = createService({ log }));
    async function tick() {
        if (!ctx || typeof ctx.isReady !== 'function' || !ctx.isReady()) return;
        const now = Math.floor(Date.now() / 1000);
        if (now < WINDOW_START || now > WINDOW_END) return;
        try { await getService().runTick(getAutomation() || {}); }
        catch (e) { log(`爆单计划自动化失败：${e.message || e}`); }
    }
    const api = {
        baodanJihuaGetState: () => getService().getState(),
        baodanJihuaRunTick: () => getService().runTick(getAutomation() || {}),
    };
    return {
        automation: {
            start() {
                if (!ctx.scheduler || ctx.scheduler.has('baodan-jihua_interval')) return;
                ctx.scheduler.setTimeoutTask('baodan-jihua_initial', INITIAL_DELAY_MS, () => { void tick(); });
                ctx.scheduler.setIntervalTask('baodan-jihua_interval', CHECK_INTERVAL_MS, () => { void tick(); });
            },
            stop() { if (ctx.scheduler) { ctx.scheduler.clear('baodan-jihua_initial'); ctx.scheduler.clear('baodan-jihua_interval'); } },
            getAutomation, api,
        },
        api,
        dispose() { this.automation.stop(); },
    };
}
module.exports = { createClient, createService, createAutomation, findChild, project, GROUP_ID, CHILD_ID };
