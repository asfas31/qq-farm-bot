/**
 * 餐厅相聚活动插件 - 协议客户端 + 服务 + 自动化（worker 侧）。
 * 2026-12-28 HAR 实证：ActivityService.List{scene:3} 回包含本活动
 * （组 2026122900 / 子活动 2026122901，body 字段 131）。
 * 邀新召回只展示档位与奖励，不自动邀请真人；领取帧未抓到，
 * 不自动领取（缺抓包：活动页打开后点领取的 Operate 帧）。
 */
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const GROUP_ID = 2026122900;
const CHILD_ID = 2026122901;
const BODY_FIELD = 'invite';
const WINDOW_START = 1798423200;
const WINDOW_END = 1798991999;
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
        if (!sendMsg) throw new Error('餐厅相聚插件未接通宿主连接');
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
    return {
        available: true, name: '餐厅相聚', groupId: GROUP_ID, childId: CHILD_ID,
        tiers: (body.tiers || []).map(t => ({ id: num(t.id), threshold: num(t.threshold), reward: itemText(t.reward) })),
        milestones: (body.milestones || []).map(m => ({ id: num(m.id), reward: itemText(m.reward) })),
        endTime: num(child.info && child.info.end_time),
        note: '邀新不自动邀请真人；领取帧未抓到，暂只展示',
    };
}


function createService(options = {}) {
    const client = options.client || createClient(options);
    const log = options.log || (() => {});
    async function getState() {
        const child = findChild(await client.list());
        if (!child) return { available: false, name: '餐厅相聚', groupId: GROUP_ID, childId: CHILD_ID };
        return project(child);
    }

    async function runTick() {
        // 只展示：不自动邀请真人，领取帧未抓到不自动领取。
        return { actions: [], state: await getState() };
    }

    return { getState, runTick, client };
}

function createAutomation(ctx) {
    const getAutomation = typeof ctx.getAutomation === 'function' ? ctx.getAutomation : () => ({});
    const log = (msg) => { if (ctx && ctx.log) ctx.log('canting-xiangju', msg); };
    let service = null;
    const getService = () => service || (service = createService({ log }));
    async function tick() {
        if (!ctx || typeof ctx.isReady !== 'function' || !ctx.isReady()) return;
        const now = Math.floor(Date.now() / 1000);
        if (now < WINDOW_START || now > WINDOW_END) return;
        try { await getService().runTick(getAutomation() || {}); }
        catch (e) { log(`餐厅相聚自动化失败：${e.message || e}`); }
    }
    const api = {
        cantingXiangjuGetState: () => getService().getState(),
        cantingXiangjuRunTick: () => getService().runTick(getAutomation() || {}),
    };
    return {
        automation: {
            start() {
                if (!ctx.scheduler || ctx.scheduler.has('canting-xiangju_interval')) return;
                ctx.scheduler.setTimeoutTask('canting-xiangju_initial', INITIAL_DELAY_MS, () => { void tick(); });
                ctx.scheduler.setIntervalTask('canting-xiangju_interval', CHECK_INTERVAL_MS, () => { void tick(); });
            },
            stop() { if (ctx.scheduler) { ctx.scheduler.clear('canting-xiangju_initial'); ctx.scheduler.clear('canting-xiangju_interval'); } },
            getAutomation, api,
        },
        api,
        dispose() { this.automation.stop(); },
    };
}
module.exports = { createClient, createService, createAutomation, findChild, project, GROUP_ID, CHILD_ID };
