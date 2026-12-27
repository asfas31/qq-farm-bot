import type { Application, Request, Response } from 'express';
export {};

/**
 * 公开：掉线自动弹码的二维码图片（供 watchdog 推送到 QQ 的链接打开）。
 *
 * 走面板自己的 3007 端口（公网已放行），不需要额外放行 3010。
 * watchdog 每次生成二维码时把 { token, expires(秒), file } 写入 LAST_QR_META，token 随机、约 2 分钟有效、过期自动 404。
 * 不依赖管理员登录（手机扫码的人未必已登录面板），所以挂在 /api 鉴权网关之前。
 */

const fs = require('node:fs');
const path = require('node:path');

const QR_META = process.env.QQ_RELOGIN_QR_META || '/opt/qq-relogin-watchdog/last_qr_meta.json';
const QR_DIR = process.env.QQ_RELOGIN_QR_DIR || '/opt/qq-relogin-watchdog';

function mountPublicQrRoutes(app: Application): void {
    app.get('/api/public/relogin-qr/:file', (req: Request, res: Response) => {
        try {
            const file = String(req.params.file || '');
            const token = file.replace(/\.png$/i, '');
            if (!/^[a-f0-9]{8,64}$/i.test(token)) {
                res.status(404).json({ ok: false, error: '二维码不存在' });
                return;
            }
            let meta: any = null;
            try {
                meta = JSON.parse(fs.readFileSync(QR_META, 'utf8'));
            } catch {
                res.status(404).json({ ok: false, error: '当前没有可用的登录二维码，请稍候重试' });
                return;
            }
            const expires = Number(meta?.expires) || 0;
            if (!meta || String(meta.token || '') !== token) {
                res.status(404).json({ ok: false, error: '二维码不存在或已失效' });
                return;
            }
            if (!expires || Date.now() / 1000 > expires) {
                res.status(404).json({ ok: false, error: '二维码已过期，等待机器人重新发送新的二维码' });
                return;
            }
            const resolved = path.resolve(String(meta.file || ''));
            if (!resolved.startsWith(path.resolve(QR_DIR) + path.sep) || !fs.existsSync(resolved)) {
                res.status(404).json({ ok: false, error: '二维码文件不存在' });
                return;
            }
            res.setHeader('Content-Type', 'image/png');
            res.setHeader('Cache-Control', 'no-store');
            res.send(fs.readFileSync(resolved));
        } catch {
            res.status(404).json({ ok: false, error: '二维码读取失败' });
        }
    });
}

function readQrMeta(): any | null {
    try {
        return JSON.parse(fs.readFileSync(QR_META, 'utf8'));
    } catch {
        return null;
    }
}

/** 管理员在面板里直接展示当前待扫的登录二维码（手机 QQ 摄像头对着电脑屏幕扫） */
function mountAdminQrMetaRoute(app: Application, ctx: any): void {
    const { createAdminRequired } = require('./middleware');
    const adminRequired = createAdminRequired(ctx);
    app.get('/api/admin/relogin-qr/current', adminRequired, (_req: Request, res: Response) => {
        try {
            const meta = readQrMeta();
            const expires = Number(meta?.expires) || 0;
            const available = !!(meta && meta.token && expires > Date.now() / 1000);
            if (!available) {
                res.json({ ok: true, data: { available: false } });
                return;
            }
            const resolved = path.resolve(String(meta.file || ''));
            const fileOk = resolved.startsWith(path.resolve(QR_DIR) + path.sep) && fs.existsSync(resolved);
            res.json({
                ok: true,
                data: fileOk
                    ? { available: true, token: String(meta.token), expiresAt: Math.round(expires * 1000), url: `/api/public/relogin-qr/${meta.token}.png` }
                    : { available: false },
            });
        } catch {
            res.json({ ok: true, data: { available: false } });
        }
    });
}

module.exports = { mountPublicQrRoutes, mountAdminQrMetaRoute };
