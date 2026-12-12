import type { Application, Request, Response } from 'express';
import type { AdminContext } from './context';
export {};

const systemUpdate = require('../../services/system-update');
const loginAudit = require('../../services/login-audit');
const { createModuleLogger } = require('../../services/logger');
const { createAuthRequired, getAuth, getClientIp, handleApiError } = require('./middleware');

const adminLogger = createModuleLogger('admin');

function sendUpdateError(res: Response, err: any): void {
    if (Number.isInteger(err?.statusCode)) {
        res.status(err.statusCode).json({
            ok: false,
            error: err?.message || '操作失败',
            code: err?.code,
        });
        return;
    }
    handleApiError(res, err);
}

function mountSystemUpdateRoutes(app: Application, ctx: AdminContext): void {
    const authRequired = createAuthRequired(ctx);

    app.get('/api/system/update/status', authRequired, async (_req: Request, res: Response) => {
        try {
            const data = await systemUpdate.getSystemUpdateStatus();
            res.json({ ok: true, data });
        } catch (err: any) {
            sendUpdateError(res, err);
        }
    });

    app.post('/api/system/update/check', authRequired, async (_req: Request, res: Response) => {
        try {
            const data = await systemUpdate.checkSystemUpdates();
            res.json({ ok: true, data });
        } catch (err: any) {
            sendUpdateError(res, err);
        }
    });

    app.post('/api/system/update/pull', authRequired, async (_req: Request, res: Response) => {
        try {
            const data = await systemUpdate.pullSystemUpdates();
            res.json({ ok: true, data });
        } catch (err: any) {
            sendUpdateError(res, err);
        }
    });

    app.post('/api/system/restart', authRequired, async (req: Request, res: Response) => {
        try {
            const data = await systemUpdate.restartSystemService();
            const auth = getAuth(req);
            const clientIp = getClientIp(req);
            // 重启会断掉全部账号会话，必须留痕：谁、从哪个 IP、什么时候点的。
            adminLogger.info('面板触发重启服务', {
                username: auth?.username || 'unknown',
                role: auth?.role || 'unknown',
                ip: clientIp,
                manager: data?.manager,
            });
            loginAudit.recordLoginAudit({
                username: auth?.username || 'unknown',
                role: (auth?.role as any) || 'unknown',
                ip: clientIp,
                action: 'restart',
                result: 'success',
                reason: `manager=${data?.manager || 'unknown'}`,
                userAgent: String(req.headers['user-agent'] || ''),
            });
            // 等响应发完再退出：client.js 的 SIGTERM 处理会停 HTTP 服务并 detach worker，
            // 之后由 systemd / start.sh 自动拉起新进程。
            res.once('finish', () => {
                setTimeout(() => {
                    try {
                        process.kill(process.pid, 'SIGTERM');
                    } catch {
                        process.exit(0);
                    }
                }, data.delayMs);
            });
            res.json({ ok: true, data });
        } catch (err: any) {
            sendUpdateError(res, err);
        }
    });

    app.post('/api/system/update/apply', authRequired, async (req: Request, res: Response) => {
        try {
            const pullFirst = req.body?.pullFirst !== false;
            const data = await systemUpdate.applySystemUpdate({ pullFirst });
            res.json({ ok: true, data });
        } catch (err: any) {
            sendUpdateError(res, err);
        }
    });

    app.post('/api/system/update/rollback', authRequired, async (req: Request, res: Response) => {
        try {
            const data = await systemUpdate.rollbackSystemRelease(req.body?.releaseId);
            res.json({ ok: true, data });
        } catch (err: any) {
            sendUpdateError(res, err);
        }
    });

    app.post('/api/system/update/releases/delete', authRequired, async (req: Request, res: Response) => {
        try {
            const data = await systemUpdate.deleteSystemReleases({
                releaseIds: req.body?.releaseIds,
                cleanOrphans: req.body?.cleanOrphans,
            });
            res.json({ ok: true, data });
        } catch (err: any) {
            sendUpdateError(res, err);
        }
    });

    app.put('/api/system/update/backup-setting', authRequired, async (req: Request, res: Response) => {
        try {
            const data = await systemUpdate.setSystemBackupEnabled(req.body?.keepBackups);
            res.json({ ok: true, data });
        } catch (err: any) {
            sendUpdateError(res, err);
        }
    });
}

module.exports = { mountSystemUpdateRoutes };
