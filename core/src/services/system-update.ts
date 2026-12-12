import type { ReleasesSummary, RollbackReleaseItem } from './release-manager';

const { execFile, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { isProcessAlive, readLockMetadata } = require('@qq-farm-bot/session-contract');
const { getRuntimePaths, isPackaged } = require('../config/runtime-paths');
const { writeJsonFileAtomic } = require('./json-db');
const { UPDATE_SETTINGS_FILENAME, readBackupEnabled } = require('./release-compat');
const releaseManager = require('./release-manager');
const { inspectInstallation, installStamp, targetFingerprints, runningComponents, compareComponents, hostMaintenanceMessage } = require('./update-plan');

export interface IncomingCommitInfo {
    hash: string;
    shortHash: string;
    subject: string;
    author: string;
    timestampMs: number;
}

export interface PanelUpdateJobState {
    id: string;
    pid?: number;
    status: 'running' | 'succeeded' | 'failed';
    phase: string;
    detail?: string;
    startedAt: number;
    updatedAt: number;
    finishedAt?: number;
    exitCode?: number | null;
    error?: string;
    fromCommit?: string;
    targetCommit?: string;
    recentLines: string[];
}

export interface SystemUpdateStatus {
    mode: 'source' | 'docker' | 'binary' | 'unknown';
    gitSupported: boolean;
    unsupportedReason: string;
    applySupported: boolean;
    applyUnsupportedReason: string;
    branch: string;
    detached: boolean;
    commit: string;
    shortCommit: string;
    commitSubject: string;
    startupCommit: string;
    needsApply: boolean;
    updateHint: string;
    hostMaintenance: string;
    upstream: string;
    remote: string;
    remoteBranch: string;
    behindCount: number;
    aheadCount: number;
    dirtyFiles: string[];
    incomingCommits: IncomingCommitInfo[];
    canCheck: boolean;
    canPull: boolean;
    canApply: boolean;
    restartSupported: boolean;
    restartManager: 'systemd' | 'control' | 'none';
    restartReason: string;
    deployBusy: boolean;
    lastCheckedAt: number | null;
    lastCheckError: string;
    lastPulledAt: number | null;
    job: PanelUpdateJobState | null;
    releases: RollbackReleaseItem[];
    releasesSummary: ReleasesSummary;
    keepBackups: boolean;
}

export interface SystemUpdateServiceOptions {
    repoRoot?: string | null;
    runtimeDir?: string;
    releasesDir?: string;
    isPackaged?: boolean;
    isDocker?: boolean;
    invocationId?: string;
    controlManaged?: boolean;
    spawnRunner?: typeof spawn;
    execGit?: (cwd: string, args: string[], opts?: { timeoutMs?: number }) => Promise<string>;
    now?: () => number;
}

function createUpdateError(message: string, statusCode = 400, code = 'SYSTEM_UPDATE_ERROR'): Error {
    return Object.assign(new Error(message), { statusCode, code });
}

/**
 * 网页内重启依赖进程退出后被自动拉起：systemd 的 Restart=always 或 start.sh 守护。
 * 直接 node 启动时退出就真的停了，必须拒绝，否则点一下按钮就把面板关掉。
 */
export function resolveRestartSupport(invocationId: string, controlManaged: boolean): {
    supported: boolean;
    manager: 'systemd' | 'control' | 'none';
    reason: string;
} {
    if (invocationId) {
        return { supported: true, manager: 'systemd', reason: 'systemd 会在进程退出后自动拉起服务' };
    }
    if (controlManaged) {
        return { supported: true, manager: 'control', reason: 'start.sh 守护进程会在进程退出后自动拉起服务' };
    }
    return { supported: false, manager: 'none', reason: '当前进程没有自动拉起机制，重启后面板不会恢复，需到终端手动重启' };
}

function defaultExecGit(cwd: string, args: string[], opts: { timeoutMs?: number } = {}): Promise<string> {
    // 拉取/检查更新走公网，GitHub 在国内线路经常长时间无响应，
    // 默认 25s 只够本地操作；网络类命令由调用方传更长的超时。
    const timeoutMs = Number.isFinite(opts.timeoutMs) ? Number(opts.timeoutMs) : 25000;
    return new Promise((resolve, reject) => {
        execFile('git', args, {
            cwd,
            env: {
                ...process.env,
                GIT_TERMINAL_PROMPT: '0',
                LC_ALL: 'C',
            },
            timeout: timeoutMs,
            maxBuffer: 2 * 1024 * 1024,
            windowsHide: true,
        }, (err: any, stdout: string, stderr: string) => {
            if (!err) {
                resolve(String(stdout || ''));
                return;
            }
            const timedOut = err.killed === true || err.code === 'ETIMEDOUT' || err.signal === 'SIGTERM';
            const detail = timedOut
                ? `git ${args.find(arg => !arg.startsWith('-') && !arg.includes('=')) || args[0] || ''} 超时（${Math.round(timeoutMs / 1000)}s），远程无响应或网络不稳定`
                : String(stderr || stdout || err.message || 'Git 执行失败').trim();
            reject(Object.assign(new Error(detail), { code: timedOut ? 'GIT_TIMEOUT' : (err.code || 'GIT_EXEC_FAILED') }));
        });
    });
}

// GitHub 直连在国内线路经常卡在 TCP 连接阶段，这两个镜像只用于只读的 fetch/pull，
// 推送始终走 origin，避免把代码推到第三方。
const GIT_MIRROR_PREFIXES = ['https://ghproxy.net/', 'https://gh-proxy.com/'];

/** 镜像尝试时改写 git 参数：fetch 必须带 refspec，否则 remote-tracking 引用不会更新。 */
export function buildNetworkGitArgs(args: string[], remote: string | undefined, originUrl: string, mirror: string): string[] {
    if (!mirror || !remote || !/^https?:\/\//.test(originUrl))
        return args;
    // origin 已经是镜像地址时不要再拼一层：那会变成 gh-proxy → ghproxy → github，
    // 上游会当成不存在的仓库直接 404（实测 "repository ... not found"）。
    if (GIT_MIRROR_PREFIXES.some(prefix => originUrl.startsWith(prefix)))
        return args;
    const mapped = args.map(arg => arg === remote ? `${mirror}${originUrl}` : arg);
    if (args.includes('fetch')) {
        mapped.push(`+refs/heads/*:refs/remotes/${remote}/*`);
    }
    return mapped;
}

function resolveSourceRepoRoot(appRoot: string, explicitRoot?: string | null): string | null {
    const candidates: string[] = [];
    if (explicitRoot) candidates.push(path.resolve(explicitRoot));
    if (process.env.FARM_REPO_ROOT) candidates.push(path.resolve(process.env.FARM_REPO_ROOT));
    candidates.push(path.resolve(appRoot, '..'));
    candidates.push(path.resolve(appRoot, '..', '..', '..'));

    for (const candidate of candidates) {
        if (!candidate) continue;
        try {
            if (fs.existsSync(path.join(candidate, '.git'))) {
                return candidate;
            }
        } catch {
            // ignore inaccessible candidates
        }
    }
    return null;
}

function createSystemUpdateService(options: SystemUpdateServiceOptions = {}) {
    const now = options.now || Date.now;
    const execGit = options.execGit || defaultExecGit;
    const spawnRunner = options.spawnRunner || spawn;

    let lastCheckedAt: number | null = null;
    let lastCheckError = '';
    let lastPulledAt: number | null = null;
    let operationLock: Promise<any> = Promise.resolve();

    /**
     * 公网 git 操作统一入口：慢速阈值让卡死的连接主动断开，
     * 多次重试抵消 GitHub 线路抖动；每次尝试的耗时按指数退避。
     */
    const execGitNetwork = async (
        cwd: string,
        args: string[],
        opts: { attempts?: number; timeoutMs?: number; remote?: string } = {},
    ): Promise<string> => {
        const attempts = Math.max(1, opts.attempts ?? 3);
        const timeoutMs = Math.max(5000, opts.timeoutMs ?? 60000);
        let originUrl = '';
        if (opts.remote) {
            try {
                originUrl = String(await execGit(cwd, ['remote', 'get-url', opts.remote], { timeoutMs: 5000 })).trim();
            } catch {
                // 拿不到远端地址时只走直连，不猜测镜像地址
            }
        }
        const mirrorUsable = /^https?:\/\//.test(originUrl);
        let lastError: any = null;
        for (let attempt = 0; attempt < attempts; attempt++) {
            const mirror = attempt === 0 || !mirrorUsable
                ? ''
                : GIT_MIRROR_PREFIXES[(attempt - 1) % GIT_MIRROR_PREFIXES.length];
            const attemptArgs = buildNetworkGitArgs(args, opts.remote, originUrl, mirror);
            try {
                return await execGit(cwd, [
                    '-c', 'http.lowSpeedLimit=1000',
                    '-c', 'http.lowSpeedTime=20',
                    ...attemptArgs,
                ], { timeoutMs });
            } catch (err: any) {
                lastError = err;
                if (attempt < attempts - 1) {
                    await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
                }
            }
        }
        throw lastError;
    };

    const withOpMutex = async <T>(fn: () => Promise<T>): Promise<T> => {
        const previous = operationLock;
        let release!: () => void;
        operationLock = new Promise<void>((resolve) => {
            release = resolve;
        });
        await previous.catch(() => {});
        try {
            return await fn();
        } finally {
            release();
        }
    };

    const getRestartSupport = () => resolveRestartSupport(
        options.invocationId ?? process.env.INVOCATION_ID ?? '',
        options.controlManaged ?? (process.env.FARM_CONTROL_MANAGED === '1'),
    );

    const getPaths = () => {
        const paths = getRuntimePaths();
        const runtimeDir = options.runtimeDir ? path.resolve(options.runtimeDir) : paths.runtimeDir;
        return { ...paths, runtimeDir };
    };

    const detectEnv = async () => {
        const paths = getPaths();
        const packaged = options.isPackaged ?? isPackaged;
        const docker = options.isDocker ?? (process.env.FARM_RELEASE_ID === 'docker' || fs.existsSync('/.dockerenv'));
        const repoRoot = packaged || docker ? null : resolveSourceRepoRoot(paths.appRoot, options.repoRoot);

        if (packaged) {
            return {
                paths,
                mode: 'binary' as const,
                repoRoot: null,
                gitSupported: false,
                unsupportedReason: '当前以独立可执行文件运行，不支持在网页内检查或拉取 Git 更新。',
                applySupported: false,
                applyUnsupportedReason: '独立可执行文件不支持网页内在线更新。',
            };
        }
        if (docker) {
            return {
                paths,
                mode: 'docker' as const,
                repoRoot: null,
                gitSupported: false,
                unsupportedReason: '当前运行在 Docker 容器中，请重建镜像或执行 docker compose up -d --build --no-deps qq-farm-bot 更新。',
                applySupported: false,
                applyUnsupportedReason: 'Docker 容器请通过镜像重建更新，不支持容器内自更新。',
            };
        }
        if (!repoRoot) {
            return {
                paths,
                mode: 'unknown' as const,
                repoRoot: null,
                gitSupported: false,
                unsupportedReason: '未找到 Git 仓库根目录（.git），当前运行方式不支持检查更新。',
                applySupported: false,
                applyUnsupportedReason: '未找到 Git 仓库根目录，无法执行在线更新。',
            };
        }

        let gitReady = true;
        try {
            await execGit(repoRoot, ['--version']);
        } catch {
            gitReady = false;
        }
        if (!gitReady) {
            return {
                paths,
                mode: 'source' as const,
                repoRoot,
                gitSupported: false,
                unsupportedReason: '运行环境中未安装 git 或不可执行，无法检查更新。',
                applySupported: false,
                applyUnsupportedReason: '运行环境中未找到 git 命令。',
            };
        }

        const serviceControlPath = path.join(repoRoot, 'tools', 'service-control.mjs');
        const hasControlScript = fs.existsSync(serviceControlPath);
        const invocationId = options.invocationId ?? process.env.INVOCATION_ID ?? '';
        const controlManaged = options.controlManaged ?? (process.env.FARM_CONTROL_MANAGED === '1');

        let applySupported = false;
        let applyUnsupportedReason = '';
        if (!hasControlScript) {
            applyUnsupportedReason = '缺少 tools/service-control.mjs，拉取代码后请手动重启服务。';
        } else if (invocationId) {
            applyUnsupportedReason = '当前服务由 systemd 托管，可先在网页拉取代码，再到终端执行更新或重启。';
        } else if (!controlManaged) {
            applyUnsupportedReason = '仅通过 start.sh 启动的后台托管模式支持网页一键更新；当前可先拉取代码，再执行 bash ./update.sh all 或重启生效。';
        } else {
            applySupported = true;
        }

        return {
            paths,
            mode: 'source' as const,
            repoRoot,
            gitSupported: true,
            unsupportedReason: '',
            applySupported,
            applyUnsupportedReason,
        };
    };

    const getJobFilePath = (runtimeDir: string) => path.join(runtimeDir, 'panel-update-job.json');
    const getJobLogPath = (runtimeDir: string) => path.join(runtimeDir, 'panel-update-job.log');

    const isDeployLockAlive = (runtimeDir: string): boolean => {
        const lock = readLockMetadata(path.join(runtimeDir, 'deploy-operation.lock'));
        return Boolean(lock && isProcessAlive(lock.pid, lock.processStart));
    };

    const readJobState = (runtimeDir: string): PanelUpdateJobState | null => {
        const jobFile = getJobFilePath(runtimeDir);
        try {
            if (!fs.existsSync(jobFile)) return null;
            const parsed = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
            if (!parsed || typeof parsed !== 'object' || !parsed.status) return null;
            const job: PanelUpdateJobState = {
                id: String(parsed.id || ''),
                pid: Number(parsed.pid) || undefined,
                status: parsed.status === 'succeeded' || parsed.status === 'failed' ? parsed.status : 'running',
                phase: String(parsed.phase || ''),
                detail: parsed.detail ? String(parsed.detail) : undefined,
                startedAt: Number(parsed.startedAt) || 0,
                updatedAt: Number(parsed.updatedAt) || 0,
                finishedAt: Number(parsed.finishedAt) || undefined,
                exitCode: typeof parsed.exitCode === 'number' ? parsed.exitCode : undefined,
                error: parsed.error ? String(parsed.error) : undefined,
                fromCommit: parsed.fromCommit ? String(parsed.fromCommit) : undefined,
                targetCommit: parsed.targetCommit ? String(parsed.targetCommit) : undefined,
                recentLines: Array.isArray(parsed.recentLines) ? parsed.recentLines.map((l: unknown) => String(l)).slice(-30) : [],
            };
            if (job.status === 'running') {
                const pidAlive = Boolean(job.pid && isProcessAlive(job.pid));
                const lockAlive = isDeployLockAlive(runtimeDir);
                const ageMs = now() - (job.startedAt || 0);
                if (!pidAlive && !lockAlive && ageMs > 3000) {
                    const failedJob: PanelUpdateJobState = {
                        ...job,
                        status: 'failed',
                        finishedAt: now(),
                        error: job.error || '后台任务意外中断，详细日志见 runtime/panel-update-job.log',
                    };
                    try {
                        writeJsonFileAtomic(jobFile, failedJob);
                    } catch {
                        // ignore write error during status read
                    }
                    return failedJob;
                }
            }
            return job;
        } catch {
            return null;
        }
    };

    const inspectRepoLocal = async (repoRoot: string) => {
        const branchRaw = (await execGit(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
        const detached = !branchRaw || branchRaw === 'HEAD';
        const branch = detached ? '' : branchRaw;
        const commit = (await execGit(repoRoot, ['rev-parse', 'HEAD'])).trim();
        const shortCommit = (await execGit(repoRoot, ['rev-parse', '--short', 'HEAD'])).trim();
        const commitSubject = (await execGit(repoRoot, ['log', '-1', '--format=%s', 'HEAD']).catch(() => '')).trim();
        const upstream = detached
            ? ''
            : (await execGit(repoRoot, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']).catch(() => '')).trim();

        let remote = '';
        let remoteBranch = '';
        if (upstream) {
            const cfgRemote = (await execGit(repoRoot, ['config', '--get', `branch.${branch}.remote`]).catch(() => '')).trim();
            if (cfgRemote && upstream.startsWith(`${cfgRemote}/`)) {
                remote = cfgRemote;
                remoteBranch = upstream.slice(cfgRemote.length + 1);
            } else {
                const slash = upstream.indexOf('/');
                remote = slash > 0 ? upstream.slice(0, slash) : '';
                remoteBranch = slash > 0 ? upstream.slice(slash + 1) : '';
            }
        }

        const dirtyRaw = await execGit(repoRoot, ['status', '--porcelain', '--untracked-files=no']);
        const dirtyFiles = dirtyRaw
            .split(/\r?\n/)
            .map(line => line.trimEnd())
            .filter(Boolean)
            .slice(0, 50);

        let aheadCount = 0;
        let behindCount = 0;
        let incomingCommits: IncomingCommitInfo[] = [];
        if (upstream) {
            const countsRaw = (await execGit(repoRoot, ['rev-list', '--left-right', '--count', 'HEAD...@{u}'])).trim();
            const [aheadStr = '0', behindStr = '0'] = countsRaw.split(/\s+/);
            aheadCount = Math.max(0, Number(aheadStr) || 0);
            behindCount = Math.max(0, Number(behindStr) || 0);
            if (behindCount > 0) {
                const logRaw = await execGit(repoRoot, [
                    'log',
                    '--format=%H%x1f%h%x1f%s%x1f%an%x1f%ct',
                    '-n',
                    '10',
                    'HEAD..@{u}',
                ]).catch(() => '');
                incomingCommits = logRaw
                    .split(/\r?\n/)
                    .filter(Boolean)
                    .map((line) => {
                        const [hash = '', shortHash = '', subject = '', author = '', secStr = '0'] = line.split('\x1F');
                        return {
                            hash,
                            shortHash,
                            subject,
                            author,
                            timestampMs: (Number(secStr) || 0) * 1000,
                        };
                    });
            }
        }

        return {
            branch,
            detached,
            commit,
            shortCommit,
            commitSubject,
            upstream,
            remote,
            remoteBranch,
            aheadCount,
            behindCount,
            dirtyFiles,
            incomingCommits,
        };
    };

    const assertUpdatableBranch = (repo: Pick<SystemUpdateStatus, 'detached' | 'upstream' | 'remote' | 'remoteBranch' | 'dirtyFiles' | 'aheadCount'>): void => {
        if (repo.detached || !repo.upstream || !repo.remote || !repo.remoteBranch) {
            throw createUpdateError('当前分支未关联远程跟踪分支，或处于游离 HEAD 状态', 400, 'NO_UPSTREAM');
        }
        if (repo.dirtyFiles.length > 0) {
            throw createUpdateError(`工作区存在未提交的本地修改（${repo.dirtyFiles[0]}），已阻止自动拉取`, 409, 'DIRTY_WORKTREE');
        }
        if (repo.aheadCount > 0) {
            throw createUpdateError('当前分支包含未推送的本地提交，无法执行快进拉取（--ff-only）', 409, 'BRANCH_DIVERGED');
        }
    };

    const getReleasesDirForEnv = (envInfo: Awaited<ReturnType<typeof detectEnv>>): string => {
        if (envInfo.mode === 'docker' || envInfo.mode === 'binary') return '';
        return releaseManager.resolveReleasesDir(envInfo.repoRoot || options.repoRoot || null, options.releasesDir);
    };

    let repoSnapshot: Awaited<ReturnType<typeof inspectRepoLocal>>;
    let targetsKey = '';
    let targets: Promise<Record<'web' | 'backend' | 'host', string> | null> | null = null;
    let releasesData = { releases: [] as RollbackReleaseItem[], summary: releaseManager.createEmptySummary() };

    const getStatus = async (refresh = false): Promise<SystemUpdateStatus> => {
        const envInfo = await detectEnv();
        const restart = getRestartSupport();
        const job = readJobState(envInfo.paths.runtimeDir);
        const deployBusy = job?.status === 'running' || isDeployLockAlive(envInfo.paths.runtimeDir);
        const releasesDir = getReleasesDirForEnv(envInfo);
        const keepBackups = readBackupEnabled(envInfo.paths.runtimeDir);
        if (releasesDir && !deployBusy) {
            releasesData = await releaseManager.listReleases({
                repoRoot: envInfo.repoRoot,
                runtimeDir: envInfo.paths.runtimeDir,
                releasesDir,
                appRoot: envInfo.paths.appRoot,
                applySupported: envInfo.applySupported,
                deployBusy,
                execGit,
            });
        }

        if (!envInfo.gitSupported || !envInfo.repoRoot) {
            return {
                mode: envInfo.mode,
                gitSupported: false,
                unsupportedReason: envInfo.unsupportedReason,
                applySupported: false,
                applyUnsupportedReason: envInfo.applyUnsupportedReason,
                branch: '',
                detached: false,
                commit: '',
                shortCommit: '',
                commitSubject: '',
                startupCommit: '',
                needsApply: false,
                updateHint: '',
                hostMaintenance: '',
                upstream: '',
                remote: '',
                remoteBranch: '',
                behindCount: 0,
                aheadCount: 0,
                dirtyFiles: [],
                incomingCommits: [],
                canCheck: false,
                canPull: false,
                canApply: false,
                restartSupported: restart.supported,
                restartManager: restart.manager,
                restartReason: restart.reason,
                deployBusy,
                lastCheckedAt,
                lastCheckError,
                lastPulledAt,
                job,
                releases: releasesData.releases,
                releasesSummary: releasesData.summary,
                keepBackups,
            };
        }

        const root = envInfo.repoRoot;
        if (refresh || !repoSnapshot || (!deployBusy && repoSnapshot.commit !== (await execGit(root, ['rev-parse', 'HEAD'])).trim())) {
            repoSnapshot = await inspectRepoLocal(root);
        }
        const repo = repoSnapshot;
        const activeBackend = releasesData.releases.find(item => item.isActive);
        const startupCommit = activeBackend?.commit || activeBackend?.shortCommit || '';
        let needsApply = false;
        let updateHint = '';
        let hostMaintenance = '';
        if (envInfo.applySupported && fs.existsSync(path.join(root, 'turbo.json'))) {
            // HEAD only invalidates the target cache. CLI rollbacks can change the serving releases at any time.
            const stampTime = fs.statSync(path.join(root, installStamp), { throwIfNoEntry: false })?.mtimeMs;
            const key = `${root}:${repo.commit}:${stampTime}`;
            if (!deployBusy && (refresh || !targets || key !== targetsKey)) {
                targetsKey = key;
                targets = inspectInstallation(root).needed ? Promise.resolve(null) : targetFingerprints(root);
            }
            const hashes = await targets;
            if (hashes) {
                const live = runningComponents({ repoRoot: root, releasesDir, runtimeDir: envInfo.paths.runtimeDir });
                const plan = compareComponents(hashes, live);
                needsApply = plan.web || plan.backend;
                const components = [plan.web && '网页端', plan.backend && '服务端'].filter(Boolean).join('和');
                if (needsApply) updateHint = `${components}有新内容待生效，点击「应用更新」即可切换。`;
                hostMaintenance = hostMaintenanceMessage(plan.host);
            } else if (!deployBusy) {
                needsApply = true;
                updateHint = '点击「应用更新」准备所需文件，再检查网页端和服务端是否有更新。';
            }
        }
        const canCheck = Boolean(!repo.detached && repo.upstream);
        const canPull = Boolean(
            canCheck
            && !deployBusy
            && repo.behindCount > 0
            && repo.aheadCount === 0
            && repo.dirtyFiles.length === 0,
        );
        const canApply = Boolean(
            envInfo.applySupported
            && !deployBusy
            && canCheck
            && !repo.aheadCount
            && !repo.dirtyFiles.length
            && (needsApply || canPull),
        );

        return {
            mode: envInfo.mode,
            gitSupported: true,
            unsupportedReason: '',
            applySupported: envInfo.applySupported,
            applyUnsupportedReason: envInfo.applyUnsupportedReason,
            branch: repo.branch,
            detached: repo.detached,
            commit: repo.commit,
            shortCommit: repo.shortCommit,
            commitSubject: repo.commitSubject,
            startupCommit,
            needsApply,
            updateHint,
            hostMaintenance,
            upstream: repo.upstream,
            remote: repo.remote,
            remoteBranch: repo.remoteBranch,
            behindCount: repo.behindCount,
            aheadCount: repo.aheadCount,
            dirtyFiles: repo.dirtyFiles,
            incomingCommits: repo.incomingCommits,
            canCheck,
            canPull,
            canApply,
            restartSupported: restart.supported,
            restartManager: restart.manager,
            restartReason: restart.reason,
            deployBusy,
            lastCheckedAt,
            lastCheckError,
            lastPulledAt,
            job,
            releases: releasesData.releases,
            releasesSummary: releasesData.summary,
            keepBackups,
        };
    };

    const runCheckUnlocked = async (): Promise<SystemUpdateStatus> => {
        const envInfo = await detectEnv();
        if (!envInfo.gitSupported || !envInfo.repoRoot) {
            throw createUpdateError(envInfo.unsupportedReason || '当前运行方式不支持检查更新', 400, 'UNSUPPORTED_ENVIRONMENT');
        }
        const repo = await inspectRepoLocal(envInfo.repoRoot);
        if (repo.detached || !repo.upstream || !repo.remote) {
            throw createUpdateError('当前分支未关联远程跟踪分支，或处于游离 HEAD 状态', 400, 'NO_UPSTREAM');
        }
        try {
            await execGitNetwork(envInfo.repoRoot, ['fetch', '--prune', repo.remote], { attempts: 3, timeoutMs: 25000, remote: repo.remote });
            lastCheckedAt = now();
            lastCheckError = '';
        } catch (err: any) {
            lastCheckedAt = now();
            lastCheckError = err?.message || '检查远程更新失败';
            throw createUpdateError(`检查远程更新失败（直连与镜像均已尝试）：${lastCheckError}`, 400, 'GIT_FETCH_FAILED');
        }
        return getStatus(true);
    };

    const runPullUnlocked = async (): Promise<{
        pulled: boolean;
        fromCommit: string;
        toCommit: string;
        status: SystemUpdateStatus;
    }> => {
        const envInfo = await detectEnv();
        if (!envInfo.gitSupported || !envInfo.repoRoot) {
            throw createUpdateError(envInfo.unsupportedReason || '当前运行方式不支持拉取更新', 400, 'UNSUPPORTED_ENVIRONMENT');
        }
        const currentJob = readJobState(envInfo.paths.runtimeDir);
        if (currentJob?.status === 'running' || isDeployLockAlive(envInfo.paths.runtimeDir)) {
            throw createUpdateError('当前已有部署或更新任务正在运行，请稍候完成后再试', 409, 'UPDATE_BUSY');
        }
        const repo = await inspectRepoLocal(envInfo.repoRoot);
        assertUpdatableBranch(repo);
        if (repo.behindCount === 0) {
            return {
                pulled: false,
                fromCommit: repo.shortCommit,
                toCommit: repo.shortCommit,
                status: await getStatus(true),
            };
        }

        const fromCommit = repo.shortCommit;
        try {
            await execGitNetwork(envInfo.repoRoot, ['pull', '--ff-only', repo.remote, repo.remoteBranch], { attempts: 3, timeoutMs: 30000, remote: repo.remote });
            // 镜像 pull 用 URL 作仓库参数，不会刷新跟踪分支；FETCH_HEAD 此时就是远端 tip。
            await execGit(envInfo.repoRoot, ['update-ref', `refs/remotes/${repo.remote}/${repo.remoteBranch}`, 'FETCH_HEAD']).catch(() => {});
            lastPulledAt = now();
        } catch (err: any) {
            throw createUpdateError(`拉取代码失败：${err?.message || 'git pull 执行失败'}`, 400, 'GIT_PULL_FAILED');
        }
        const nextStatus = await getStatus(true);
        return {
            pulled: nextStatus.shortCommit !== fromCommit,
            fromCommit,
            toCommit: nextStatus.shortCommit,
            status: nextStatus,
        };
    };

    const checkForUpdates = () => withOpMutex(runCheckUnlocked);
    const pullUpdates = () => withOpMutex(runPullUnlocked);

    const launchDetachedControlJob = async (params: {
        envInfo: Awaited<ReturnType<typeof detectEnv>>;
        args: string[];
        jobIdPrefix: string;
        phase: string;
        recentLine: string;
        fromCommit: string;
        targetCommit: string;
    }): Promise<PanelUpdateJobState> => {
        const runtimeDir = params.envInfo.paths.runtimeDir;
        fs.mkdirSync(runtimeDir, { recursive: true });
        const jobFile = getJobFilePath(runtimeDir);
        const logFile = getJobLogPath(runtimeDir);
        const startedAt = now();
        const initialJob: PanelUpdateJobState = {
            id: `${params.jobIdPrefix}_${crypto.randomUUID().slice(0, 8)}`,
            status: 'running',
            phase: params.phase,
            detail: '',
            startedAt,
            updatedAt: startedAt,
            fromCommit: params.fromCommit,
            targetCommit: params.targetCommit,
            recentLines: [params.recentLine],
        };
        const controlScript = path.join(params.envInfo.repoRoot!, 'tools', 'service-control.mjs');
        const outFd = fs.openSync(logFile, 'w');
        try {
            writeJsonFileAtomic(jobFile, initialJob);
            const childEnv: NodeJS.ProcessEnv = {
                ...process.env,
                NODE_ENV: process.env.NODE_ENV || 'production',
                FARM_DATA_DIR: params.envInfo.paths.dataDir,
                FARM_RUNTIME_DIR: runtimeDir,
                FARM_HOST_DATA_DIR: params.envInfo.paths.hostDataDir,
                FARM_HOST_LOG_DIR: params.envInfo.paths.hostLogDir,
                FARM_BACKEND_LOG_DIR: params.envInfo.paths.backendLogDir,
                FARM_SESSION_SOCKET: params.envInfo.paths.sessionSocketConfigured,
                FARM_UPDATE_JOB_FILE: jobFile,
            };
            const resolvedReleasesDir = getReleasesDirForEnv(params.envInfo);
            if (resolvedReleasesDir) {
                childEnv.FARM_RELEASES_DIR = resolvedReleasesDir;
            }
            const child = spawnRunner(process.execPath, [controlScript, ...params.args], {
                cwd: params.envInfo.repoRoot!,
                env: childEnv,
                detached: true,
                stdio: ['ignore', outFd, outFd],
                windowsHide: true,
            });
            await new Promise<void>((resolve, reject) => {
                child.once('error', reject);
                child.once('spawn', resolve);
            });
            initialJob.pid = child.pid;
            child.unref();
        } catch (err: any) {
            const failedJob: PanelUpdateJobState = {
                ...initialJob,
                status: 'failed',
                finishedAt: now(),
                error: err?.message || '无法启动操作进程',
            };
            writeJsonFileAtomic(jobFile, failedJob);
            throw createUpdateError(`启动后台任务失败：${err?.message || err}`, 500, 'SPAWN_UPDATE_FAILED');
        } finally {
            fs.closeSync(outFd);
        }
        return initialJob;
    };

    const applyUpdate = (applyOptions: { pullFirst?: boolean } = {}) => withOpMutex(async () => {
        const envInfo = await detectEnv();
        if (!envInfo.gitSupported || !envInfo.repoRoot) {
            throw createUpdateError(envInfo.unsupportedReason || '当前运行方式不支持更新', 400, 'UNSUPPORTED_ENVIRONMENT');
        }
        if (!envInfo.applySupported) {
            throw createUpdateError(envInfo.applyUnsupportedReason || '当前运行方式不支持网页内一键在线更新', 400, 'APPLY_UNSUPPORTED');
        }
        const currentJob = readJobState(envInfo.paths.runtimeDir);
        if (currentJob?.status === 'running' || isDeployLockAlive(envInfo.paths.runtimeDir)) {
            throw createUpdateError('已有部署或更新任务正在运行，请稍候查看进度', 409, 'UPDATE_BUSY');
        }

        const pullFirst = applyOptions.pullFirst !== false;
        let statusNow = pullFirst ? await runCheckUnlocked() : await getStatus(true);
        if (pullFirst && statusNow.behindCount > 0) statusNow = (await runPullUnlocked()).status;
        assertUpdatableBranch(statusNow);
        if (statusNow.deployBusy) {
            throw createUpdateError('已有部署或更新任务正在运行，请稍候查看进度', 409, 'UPDATE_BUSY');
        }
        if (!statusNow.needsApply) {
            return { job: null, status: statusNow };
        }

        const initialJob = await launchDetachedControlJob({
            envInfo,
            args: ['update', 'all'],
            jobIdPrefix: 'upd',
            phase: '正在准备更新',
            recentLine: '正在启动更新任务…',
            fromCommit: statusNow.startupCommit.slice(0, 7),
            targetCommit: statusNow.shortCommit,
        });

        return {
            job: initialJob,
            status: await getStatus(),
        };
    });

    const rollbackRelease = (releaseId: unknown) => withOpMutex(async () => {
        const envInfo = await detectEnv();
        if (!envInfo.gitSupported || !envInfo.repoRoot) {
            throw createUpdateError(envInfo.unsupportedReason || '当前运行方式不支持回滚', 400, 'UNSUPPORTED_ENVIRONMENT');
        }
        if (!envInfo.applySupported) {
            throw createUpdateError(envInfo.applyUnsupportedReason || '当前运行方式不支持网页内版本回滚', 400, 'APPLY_UNSUPPORTED');
        }
        const targetId = typeof releaseId === 'string' ? releaseId.trim() : '';
        if (!/^backend-[\w.-]+$/.test(targetId)) {
            throw createUpdateError('无效的历史版本标识', 400, 'INVALID_RELEASE_ID');
        }

        const statusNow = await getStatus();
        if (statusNow.deployBusy) {
            throw createUpdateError('已有部署或更新任务正在运行，请稍候查看进度', 409, 'UPDATE_BUSY');
        }
        const target = statusNow.releases.find(item => item.releaseId === targetId);
        if (!target) {
            throw createUpdateError('未找到指定的历史版本备份', 404, 'RELEASE_NOT_FOUND');
        }
        if (target.isActive) {
            throw createUpdateError('目标版本已在运行中，无需回滚', 400, 'ALREADY_ACTIVE_RELEASE');
        }
        if (!target.compat.compatible) {
            throw createUpdateError(`该版本与当前在线环境不兼容，无法回滚：${target.compat.reasons.join('；')}`, 409, 'INCOMPATIBLE_RELEASE');
        }

        const args = target.pairedWebReleaseId
            ? ['rollback', 'all', '--release', target.releaseId, '--web-release', target.pairedWebReleaseId]
            : ['rollback', 'backend', '--release', target.releaseId];

        const initialJob = await launchDetachedControlJob({
            envInfo,
            args,
            jobIdPrefix: 'rbk',
            phase: '正在准备回滚',
            recentLine: '正在启动回滚任务…',
            fromCommit: statusNow.startupCommit.slice(0, 7),
            targetCommit: target.shortCommit || target.releaseId,
        });

        return {
            job: initialJob,
            status: { ...statusNow, job: initialJob, deployBusy: true, canPull: false, canApply: false },
        };
    });

    const deleteReleases = (payload: { releaseIds?: unknown; cleanOrphans?: unknown } = {}) => withOpMutex(async () => {
        const envInfo = await detectEnv();
        if (envInfo.mode === 'docker' || envInfo.mode === 'binary') {
            throw createUpdateError(envInfo.unsupportedReason || '当前运行方式不支持清理历史发布目录', 400, 'UNSUPPORTED_ENVIRONMENT');
        }
        const currentJob = readJobState(envInfo.paths.runtimeDir);
        if (currentJob?.status === 'running' || isDeployLockAlive(envInfo.paths.runtimeDir)) {
            throw createUpdateError('当前已有部署或更新任务正在运行，请稍候完成后再试', 409, 'UPDATE_BUSY');
        }
        const releasesDir = getReleasesDirForEnv(envInfo);
        if (!releasesDir) {
            throw createUpdateError('未配置历史发布目录（releases）', 400, 'RELEASES_DIR_UNAVAILABLE');
        }

        const result = await releaseManager.deleteReleases({
            runtimeDir: envInfo.paths.runtimeDir,
            releasesDir,
            appRoot: envInfo.paths.appRoot,
            releaseIds: payload.releaseIds,
            cleanOrphans: payload.cleanOrphans === true,
        });

        return {
            ...result,
            status: await getStatus(),
        };
    });

    const setBackupEnabled = (enabled: unknown) => withOpMutex(async () => {
        if (typeof enabled !== 'boolean') {
            throw createUpdateError('keepBackups 参数必须是布尔值', 400, 'INVALID_BACKUP_SETTING');
        }
        const envInfo = await detectEnv();
        if (envInfo.mode === 'docker' || envInfo.mode === 'binary') {
            throw createUpdateError(envInfo.unsupportedReason || '当前运行方式不支持修改备份设置', 400, 'UNSUPPORTED_ENVIRONMENT');
        }
        writeJsonFileAtomic(path.join(envInfo.paths.runtimeDir, UPDATE_SETTINGS_FILENAME), { keepBackups: enabled });
        return { keepBackups: enabled };
    });

    /**
     * 网页重启只做前置校验：真正的退出由路由在响应发完后发 SIGTERM，
     * client.js 会优雅停掉 HTTP 服务与 worker，再由 systemd / start.sh 拉起。
     */
    const restartService = async () => {
        const restart = getRestartSupport();
        const status = await getStatus();
        if (status.mode === 'docker') {
            throw createUpdateError('Docker 容器请用 docker compose restart qq-farm-bot 重启', 400, 'RESTART_UNSUPPORTED');
        }
        if (status.mode === 'binary') {
            throw createUpdateError('独立可执行文件请在终端重启进程', 400, 'RESTART_UNSUPPORTED');
        }
        if (!restart.supported) {
            throw createUpdateError(restart.reason, 400, 'RESTART_UNSUPPORTED');
        }
        if (status.deployBusy || status.job?.status === 'running') {
            throw createUpdateError('更新任务正在运行，请等任务结束后再重启', 409, 'DEPLOY_BUSY');
        }
        return {
            restarting: true,
            manager: restart.manager,
            reason: restart.reason,
            delayMs: 800,
        };
    };

    return {
        getStatus,
        checkForUpdates,
        pullUpdates,
        applyUpdate,
        rollbackRelease,
        deleteReleases,
        setBackupEnabled,
        restartService,
    };
}

const defaultSystemUpdateService = createSystemUpdateService();

module.exports = {
    createSystemUpdateService,
    resolveRestartSupport,
    buildNetworkGitArgs,
    getSystemUpdateStatus: () => defaultSystemUpdateService.getStatus(),
    checkSystemUpdates: () => defaultSystemUpdateService.checkForUpdates(),
    pullSystemUpdates: () => defaultSystemUpdateService.pullUpdates(),
    applySystemUpdate: (options?: { pullFirst?: boolean }) => defaultSystemUpdateService.applyUpdate(options),
    rollbackSystemRelease: (releaseId: unknown) => defaultSystemUpdateService.rollbackRelease(releaseId),
    deleteSystemReleases: (payload?: { releaseIds?: unknown; cleanOrphans?: unknown }) => defaultSystemUpdateService.deleteReleases(payload),
    setSystemBackupEnabled: (enabled: unknown) => defaultSystemUpdateService.setBackupEnabled(enabled),
    restartSystemService: () => defaultSystemUpdateService.restartService(),
};
