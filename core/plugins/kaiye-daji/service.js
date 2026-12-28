/**
 * 开业大吉活动插件 - 协议客户端 + 服务 + 自动化（worker 侧）。
 * 2026-12-28 HAR 实证：ActivityService.List{scene:3} 回包含本活动
 * （组 2026122800 / 子活动 2026122801，body 字段 124）。
 * 任务 status：1 未达成、2 可领取、3 已领取；领取 Operate cmd82 参数
 * field182{task_id:0} 每次领一个可领任务（HAR 两次实证），里程碑
 * cmd83/field183{tier_id}（牧歌同构、status=2 才发）。
 */
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const GROUP_ID = 2026122800;
const CHILD_ID = 2026122801;
const BODY_FIELD = 'handbook';
const WINDOW_START = 1798423200;
const WINDOW_END = 4102329599;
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
        if (!sendMsg) throw new Error('开业大吉插件未接通宿主连接');
        const req = lookup(reqName);
        const body = Buffer.from(req.encode(req.create(payload)).finish());
        const { body: replyBody } = await sendMsg('gamepb.activitypb.ActivityService', method, body, 20000);
        if (!replyBody || !replyBody.length) return {};
        return toPlain(lookup(replyName).decode(replyBody));
    }
    return {
        list: () => call('List', 'gamepb.activitypb.ListRequest', { scene: 3 }, 'gamepb.activitypb.ListReply'),
        operate: (cmd, params, childId) => call('Operate', 'gamepb.activitypb.OperateRequest',
            { id: childId || CHILD_ID, cmd, ...params }, 'gamepb.activitypb.OperateReply'),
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
    // 活动组 id 随排期变化（2026-12-28 实测为组 2026123100 / 子活动 2026123101）：
    // 固定 id 找不到时，兜底取带 handbook 数据的那一个子活动节点。
    for (const group of (reply && reply.groups) || []) {
        for (const child of group.children || []) {
            if (child && child.handbook) return child;
        }
    }
    return null;
}
function bodyOf(node) { return (node && node[BODY_FIELD]) || null; }


function project(child) {
    const body = bodyOf(child) || {};
    const tasks = (body.tasks || []).map(t => ({
        id: num(t.id), desc: t.desc || '', progress: num(t.progress), target: num(t.target),
        status: num(t.status), chapter: num(t.chapter), reward: itemText(t.reward),
    }));
    const milestones = (body.milestones || []).map(m => ({
        id: num(m.id), threshold: num(m.threshold), status: num(m.status), reward: itemText(m.reward),
    }));
    return {
        available: true, name: '开业大吉',
        groupId: num(child.info && child.info.group_id) || GROUP_ID,
        childId: num(child.info && child.info.id) || CHILD_ID,
        score: num(body.score), tasks, milestones,
        claimableTasks: tasks.filter(t => t.status === 2).length,
        claimableMilestones: milestones.filter(m => m.status === 2).length,
        endTime: num(child.info && child.info.end_time),
    };
}


function createService(options = {}) {
    const client = options.client || createClient(options);
    const log = options.log || (() => {});
    async function getState() {
        const child = findChild(await client.list());
        if (!child) return { available: false, name: '开业大吉', groupId: GROUP_ID, childId: CHILD_ID };
        return project(child);
    }

    async function runTick(automation) {
        const actions = [];
        if (automation && automation.kaiye_daji_auto_claim === false) return { actions };
        let state = await getState();
        if (!state.available) return { actions };
        for (let i = 0; i < 30 && state.claimableTasks > 0; i += 1) {
            const reply = await client.operate(82, { task_claim: { id: 0 } }, state.childId);
            const rewards = ((reply.task_claim_result || {}).rewards || []).map(itemText).filter(Boolean);
            actions.push(`开业大吉领取任务奖励${rewards.length ? ' ' + rewards.join('、') : ''}`);
            const child = reply.node && num(reply.node.info && reply.node.info.id) === state.childId ? reply.node : findChild(await client.list());
            if (!child) break;
            state = project(child);
        }
        for (const m of state.milestones || []) {
            if (m.status !== 2) continue;
            await client.operate(83, { tier_claim: { id: m.id } }, state.childId);
            actions.push(`开业大吉领取套装里程碑 ${m.threshold} 分档 ${m.reward}`);
        }
        if (actions.length) log(actions.join('；'));
        return { actions, state };
    }

    return { getState, runTick, client };
}

function createAutomation(ctx) {
    const getAutomation = typeof ctx.getAutomation === 'function' ? ctx.getAutomation : () => ({});
    const log = (msg) => { if (ctx && ctx.log) ctx.log('kaiye-daji', msg); };
    let service = null;
    const getService = () => service || (service = createService({ log }));
    async function tick() {
        if (!ctx || typeof ctx.isReady !== 'function' || !ctx.isReady()) return;
        const now = Math.floor(Date.now() / 1000);
        if (now < WINDOW_START || now > WINDOW_END) return;
        try { await getService().runTick(getAutomation() || {}); }
        catch (e) { log(`开业大吉自动化失败：${e.message || e}`); }
    }
    const api = {
        kaiyeDajiGetState: () => getService().getState(),
        kaiyeDajiRunTick: () => getService().runTick(getAutomation() || {}),
    };
    return {
        automation: {
            start() {
                if (!ctx.scheduler || ctx.scheduler.has('kaiye-daji_interval')) return;
                ctx.scheduler.setTimeoutTask('kaiye-daji_initial', INITIAL_DELAY_MS, () => { void tick(); });
                ctx.scheduler.setIntervalTask('kaiye-daji_interval', CHECK_INTERVAL_MS, () => { void tick(); });
            },
            stop() { if (ctx.scheduler) { ctx.scheduler.clear('kaiye-daji_initial'); ctx.scheduler.clear('kaiye-daji_interval'); } },
            getAutomation, api,
        },
        api,
        dispose() { this.automation.stop(); },
    };
}
module.exports = { createClient, createService, createAutomation, findChild, project, GROUP_ID, CHILD_ID };
