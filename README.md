# QQ 农场多账号挂机 + Web 面板

> [!NOTE]
> **仓库性质：个人自用更新仓库。** 本仓库由仓库所有者自行维护，仅用于本人部署实例的源码存放、在线更新、备份与回滚，不是官方发布渠道，不对外提供下载、更新或技术支持。面板「版本更新」功能默认以本仓库 `main` 分支作为更新源，分支与提交变化即代表本人实例的部署内容。

基于 Node.js 的 QQ 农场自动化工具，提供多用户与卡密、多账号挂机、农场与好友自动化、独立图鉴与藏品、活动中心、商城、数据分析和 Web 控制面板。当前项目版本为 `20261124`，QQ 与微信游戏协议版本均为 `1.17.0.4_20261117`，两端独立维护版本配置和 TSDK/WASM。

> [!IMPORTANT]
> 首次启动会创建默认管理员 `admin` / `admin`，Web 面板默认端口为 `3007`。对外部署后请立即修改密码，并避免将未加防护的管理端口直接暴露到公网。

## 项目截图
|  |  |
| --- | --- |
| ![项目截图 1](docs/images/screenshots/screenshot-1.jpg) | ![项目截图 2](docs/images/screenshots/screenshot-2.jpg) |
| ![项目截图 3](docs/images/screenshots/screenshot-3.jpg) | ![项目截图 4](docs/images/screenshots/screenshot-4.jpg) |
| ![项目截图 5](docs/images/screenshots/screenshot-5.jpg) | ![项目截图 6](docs/images/screenshots/screenshot-6.jpg) |
| ![项目截图 7](docs/images/screenshots/screenshot-7.jpg) | ![项目截图 8](docs/images/screenshots/screenshot-8.jpg) |
| ![项目截图 9](docs/images/screenshots/screenshot-9.jpg) | ![项目截图 10](docs/images/screenshots/screenshot-10.jpg) |

## 功能概览

### 账号与登录

- 游戏账号可无限添加并独立运行，每个账号可单独配置种植、好友、自动化和执行间隔策略，并归属到具体用户（`ownerId`）
- 四种登录方式：手动填入 Code、微信扫码、`qq-miniapp-auth` + NapCat 的 QQ 扫码、独立 `qq-capture` 网关的 QQ 自动抓包
- QQ 扫码走 NapCat 内核（Docker 容器），自动抓包走 MITM 代理网关，两者互不依赖，可同时启用
- 支持账号启停、状态监控、实时日志和离线提醒
- 面板有超级管理员与普通用户：卡密开通/续期用户、用户可绑定自己的推送目标，账号与推送按归属隔离

### 农场自动化

- 自动收获、种植、浇水、除草、除虫、铲除和土地升级
- 自动施肥、多季作物补肥、指定土地类型施肥和化肥自动购买
- 支持一键务农、一键种植、一键收获、一键铲除和一键全收等面板操作
- 支持多种种植策略、背包种子优先级、作物黑名单和执行间隔配置
- 汇总任务、免费礼包、分享奖励、会员礼包、月卡礼包和图鉴奖励等每日状态，并按天自动处理支持的领取项

### 图鉴

- 在“个人 → 图鉴”中查看作物图鉴和超变图鉴的等级、进度及果实收藏状态
- 作物图鉴按游戏配置排序展示作物，收藏奖励统一放在详情弹窗中查看
- 超变图鉴依据 `Illustrated.json` 的 `param` 和 `type` 字段区分黄金果实、活动果实与装扮果实，不依赖果实名或协议奖励分类字段推断
- 超变属性弹窗顶部汇总当前生效加成，等级列表展示属性名称、触发概率或数量，以及已达成状态或所需进度
- 移动端图鉴使用四列果实布局，等级进度和弹窗样式与现有面板保持一致

### 好友互动

- 自动访问好友、偷菜、帮忙浇水、除草除虫及放草放虫
- 支持好友黑名单、安静时段和互动经验上限
- 支持已知好友 GID 的批量维护、同步参数和互动记录查询
- 好友巡查合并为单次访问：每位好友只进一次农场，一次做完帮忙（除草/除虫/浇水）、偷菜和捣乱（放草/放虫）
- 好友上场宠物按天缓存：进好友农场时顺手记录，另有后台分批的每日补齐，“护主犬经验满仍帮忙”不再每轮逐个进农场试探
- 面板可对指定好友执行单次访问或农场操作

### 背包与交易

- 查看背包，使用、出售或批量出售物品
- 根据游戏配置判断活动区间外、活动结束后和道具过期后的物品可售状态
- 查看神秘商人活动商品及购买状态
- 浏览游戏商城商品、价格、折扣和限购信息，并执行购买
- 查询种子、果实、道具和作物收益数据

### 活动中心

- 通过活动列表协议统一展示当前活动和已结束活动；未实现详情页的活动仍会显示，但不可进入玩法页面
- 千星游记：查看赛季与通行证进度，领取可用奖励
- 观星礼录：查看星座进度、点亮星座并领取奖励
- 星砂商店：查看星砂余额和活动商品，执行兑换
- 节令活动：查看当前节令并领取开放奖励
- 鹊桥寄情：查看筑桥阶段、领取鹊桥奖励，并向好友赠送鹊羽香囊
- 以薯换福：领红薯种子、分享铺子、按好友报价比价卖蜜薯、领收购提成与兑换；自动任务可每日领种子、分享、领提成并在蜜薯成熟后按报价从高到低售卖
- 以薯换福 11-28 热更适配：比价与卖薯按 `share_key` 回传当天标识，标识按 gid 落盘并跨日失效，支持补录与移出比价；`1034184` 按「本账号被限」处理，不再删有效标识，比价缓存按账号与日期隔离
- 雨落成诗：查看雷雨剩余时间和闪电变异配置，兑换或使用天气瓶，并推进气象研究节点
- 活动快照请求采用串行和重复请求合并，避免登录或切换账号时占满游戏网关请求队列
- 青梅酿酒活动已下线，前端不再提供入口；相关协议和实现暂时保留用于兼容

### Web 控制面板

- 概览、个人、活动、好友、分析、神秘商人、游戏商城和设置页面
- Socket.IO 实时状态与日志，全局使用单一暖白液态玻璃界面
- PC 端使用固定侧栏，移动端使用顶部栏和底部导航，并针对常用操作完成响应式适配
- 作物收益分析、策略预览、批量维护作物黑名单
- 设置页统一管理游戏账号、自动化策略、运行环境、管理员密码和下线提醒
- 在「系统设置 → 通知设置」中可同时启用多个推送渠道、单独测试各渠道，并设置离线自动清理时间

### QQ 机器人

- 官方 QQ 机器人：面板内用手机 QQ 扫码绑定，自动获取 AppID / AppSecret / 扫码者 OpenID；推送目标支持私聊 `c2c:`、群 `group:`、频道 `channel:`，联调时可加 `sandbox@` 前缀
- 自建机器人：通过 `onebot`、`gocqhttp` 渠道接入 NapCat / go-cqhttp，配合 `miniapp-auth` 完成宿主 QQ 扫码登录与小程序授权
- 内置渠道：Webhook、Qmsg、Server酱、PushPlus、钉钉、企业微信、飞书、Bark、PushDeer、Telegram、Discord、WxPusher、MeoW、IFTTT
- 推送按用户隔离：每个账号只推给绑定的主人，不串号
- 消息统一走 Markdown 卡片（图标 + 标题 + 引用正文 + 时间），渠道不支持 Markdown 时自动降级为纯文本
- 实时操作推送：收获、播种、出售、偷菜、施肥、帮忙、任务领取、升级、牧场收获/生产/偷取等事件，按聚合窗口 + 最小间隔 + 每日上限发送
- 离线提醒：账号下线、神秘商人到访与购买、通知测试各自独立卡片
- 免费领卡密只发放管理员预先生成的卡密，卡池为空时直接提示补充，不现场生成

### 卡密与用户

- 卡密可批量生成（天数、可用次数、备注），支持筛选、搜索和按用户/备注/卡密匹配
- 卡密列表每行有「详情」抽屉：卡密、状态、用量进度、创建/到期时间、兑换记录，可直接改备注、复制卡密、复制兑换用户、启停或删除
- 列表支持全选/反选、批量启用/禁用/改备注/删除、复制卡密和导出 CSV；抽屉内支持上一条/下一条连续核对
- 普通用户凭卡密自助注册或续期，管理员可直接建号、禁用/启用用户、续期和重置密码
- 免费领取从管理员生成的卡池发放，可调天数、可用次数、同 IP 冷却、每日上限与验证难度，并记录领取 IP/时间/卡密
- 用户可独立绑定 QQ 官方机器人推送目标（AppID/AppSecret/OpenID）与自己的日报、实时推送开关；管理员渠道与用户绑定互不覆盖

### 在线更新与回滚

- 源码运行且仓库内存在 `.git`、系统装有 `git` 时，设置页「版本更新」可检查远程分支、拉取代码并查看当前提交
- 一键应用更新要求 `tools/service-control.mjs` 且由 `start.sh` 后台托管（`FARM_CONTROL_MANAGED=1`）；systemd 托管时只拉取代码，重启交给 systemd
- 独立可执行文件与 Docker 不支持网页内自更新：二进制下载新版本，Docker 执行 `docker compose up -d --build --no-deps qq-farm-bot`
- 历史版本与回滚：通过 `start.sh` 启动或在线更新后自动生成备份，可在「历史版本与回滚」面板恢复或删除
- 更新任务状态写入 `runtime/panel-update-job.json`，日志在 `runtime/panel-update-job.log`；拉取前会检查工作区未提交修改与部署锁
- 更新源为本仓库 `origin/main`（`https://github.com/asfas31/qq-farm-bot`）：本仓库即个人自用更新仓库，提交记录就是本人实例的更新记录，不跟随其他上游仓库
- systemd / `start.sh` 托管时设置页显示「重启服务」按钮：先拉取代码并完成构建，再点按钮；面板回包后给自身发 `SIGTERM`，由守护机制拉起新进程。直接 `node` 启动时按钮隐藏，避免把面板关掉后无人拉起
- 检查与拉取依次尝试 GitHub 直连、`ghproxy.net`、`gh-proxy.com` 镜像；镜像只用于只读 `fetch/pull`，推送始终走 `origin`。镜像 `fetch` 带显式 refspec，保证 `origin/main` 与面板显示的版本号同步

## 技术栈

| 模块 | 技术 |
| --- | --- |
| 后端 | Node.js 20、Express 4、Socket.IO 4、TypeScript 5.9 |
| 前端 | Vue 3.5、Naive UI 2、Vue Router 5、Pinia 3、Vite 7、UnoCSS 66 |
| 工程 | pnpm 10.30.2、ESLint 9、Docker Compose |
| 抓包网关 | Go 1.23、`goproxy`、`gin`（`qq-capture/`） |
| 外部服务 | NapCat 4.18.28 / OneBot 11、`qq-miniapp-auth` |
| 协议 | WebSocket、Protocol Buffers、TSDK WASM |

## 快速开始

### 环境要求

| 运行方式 | 要求 |
| --- | --- |
| 源码运行 | Node.js 20.19+、pnpm 10+ |
| Docker | Docker 20+、Docker Compose 2+、Node 20.19.6（镜像内置） |
| 二进制发布版 | 无需安装 Node.js |

推荐通过 Corepack 启用项目指定版本的 pnpm：

```bash
corepack enable
pnpm --version
```

### 源码运行

Windows、Linux 和 macOS 均可使用以下方式：

```bash
git clone https://github.com/asfas31/qq-farm-bot.git
cd qq-farm-bot
pnpm install
pnpm dev
```

`pnpm dev` 会先构建前端，再启动后端服务。启动后访问：

- 本机：`http://localhost:3007`
- 局域网：`http://<服务器 IP>:3007`

如需分别启动开发服务：

```bash
# 终端 1：Vite 前端开发服务
pnpm dev:web

# 终端 2：后端开发服务
pnpm dev:core
```

只运行 `pnpm dev:core` 并由后端托管页面时，应先执行一次 `pnpm build:web`。

### Linux 后台脚本

```bash
git clone https://github.com/asfas31/qq-farm-bot.git
cd qq-farm-bot
corepack enable
bash start.sh
bash status.sh
```

首次启动会安装构建依赖并打包前端、后端和会话宿主。默认只显示当前步骤、进度和耗时。需要查看编译器的完整输出时，在命令后加 `--verbose` 或 `-v`。再次启动可复用现有发布包。如果从旧版单进程脚本迁移，请先在旧版本运行一次原有的 `bash stop.sh`，升级后启动服务并登录账号。从这次登录开始，会话由独立宿主管理。

源码部署通过 `bash start.sh` 启动后，可以在「设置 → 系统设置 → 版本更新」检查当前分支，选择「仅拉取代码」或「拉取并更新」。只改页面时，只更新网页；只改服务端时，复用当前网页。两者都已是目标版本时直接结束。第一次从旧版升级时会先记录版本信息。构建期间可以继续使用面板。新版就绪后页面会在当前位置刷新，有未保存的设置时会先提示。

「历史版本与回滚」默认开启备份。关闭后，从下次更新起不再新增可回退版本，已有备份仍可回退或手动删除。QQ、微信客户端版本一致且后端支持当前会话宿主时，可以在线回滚。有配对记录的备份会一起恢复前端，旧备份可单独回退后端。批量清理会保留正在使用的版本和旧页面仍需加载的静态资源。

| 操作 | 命令 | 对在线账号的影响 |
| --- | --- | --- |
| 拉取代码并在线更新 | `git pull --ff-only` 后运行 `bash update.sh all`（直接运行 `bash update.sh` 等效） | 先构建候选版本，再替换后端并切换前端。宿主保持连接，后端接回原会话 |
| 单独更新前端 | `bash update.sh web` | 切换页面入口，并继续提供上一版的静态资源 |
| 单独更新后端 | `bash update.sh backend` | 管理面板与业务操作短暂停顿，宿主继续发送心跳 |
| 查看会话状态 | `bash status.sh --json` | 可对照更新前后的 `sessionId`、`heartbeatReplies` 和 `backendInstanceId` |
| 配套回退前后端 | `bash rollback.sh all` | 切换到上一后端及其配套前端，会话宿主继续维持游戏连接 |
| 回退后端或前端 | `bash rollback.sh backend` 或 `bash rollback.sh web` | 使用上一版发布包。后端候选启动或接管失败时，也会自动尝试恢复旧版 |
| 暂停和恢复后端 | `bash stop.sh backend`，然后 `bash start.sh` | 已在线的账号由宿主保活，后端启动后继续使用原会话 |
| 停止全部服务 | `bash stop.sh all` | 关闭游戏连接。下次启动后需重新登录 |

直接运行 `bash stop.sh` 只显示用法。`bash stop.sh host` 会关闭会话宿主及所有游戏连接。

运行数据默认位于 `core/data/`，后端日志为 `core/data/logs/service.log`，宿主日志为 `core/data/session-host/logs/service.log`。发布包保存在 `releases/`，当前版本和进程锁位于 `runtime/`。面板内主动停止账号会关闭该账号的游戏连接。宿主退出或游戏服务器结束会话后，需要按正常流程重新登录。

### Docker Compose

```bash
git clone https://github.com/asfas31/qq-farm-bot.git
cd qq-farm-bot
docker compose up -d --build

# 更新前端与后端，并保留正在运行的会话宿主
docker compose build qq-farm-bot
docker compose up -d --no-deps qq-farm-bot

# 查看状态和日志
docker compose ps
docker compose logs -f

# 检查 Compose 配置展开结果
docker compose config

# 停止并移除容器
docker compose down
```

默认访问 `http://<服务器 IP>:3007`。修改根目录 `.env` 中的 `PORT` 后，可调整宿主机映射端口：

```dotenv
PORT=3008
TZ=Asia/Shanghai
```

Compose 分别运行 `session-host` 和 `qq-farm-bot`，通过 `qq-farm-runtime` 卷共享本地套接字。需要更换宿主镜像时，请安排账号重新登录。

Docker 数据保存在 `qq-farm-data` 和 `qq-farm-logs` 命名卷中。执行 `docker compose down` 不会删除这些卷；不要使用 `docker compose down -v`，除非确认要删除运行数据。

Compose 使用根目录作为构建上下文，Dockerfile 位于 `core/Dockerfile`。镜像构建阶段固定使用 Node `20.19.6` 和 pnpm `10.30.2`，通过 BuildKit 缓存 pnpm store，并在相互独立的阶段构建 Web、Core 和生产依赖；仅修改一侧源码时可直接复用另一侧缓存。运行阶段只保留生产依赖、编译产物、协议定义、游戏配置和 TSDK WASM。容器内部固定监听 `3007`，根目录 `.env` 中的 `PORT` 只用于宿主机端口映射。

依赖源默认使用 npm 官方源；网络受限时可以在根目录 `.env` 中覆盖构建参数后重新构建：

```dotenv
NPM_REGISTRY=https://registry.npmmirror.com/
```

如需显式指定基础镜像或 pnpm 版本，也可以配置 `NODE_IMAGE` 和 `PNPM_VERSION`。修改构建参数或排查旧缓存问题时请执行 `docker compose build --pull --no-cache`，确保重新拉取基础镜像并安装依赖。

### 二进制发布版

可从 [Releases](https://github.com/asfas31/qq-farm-bot/releases) 下载对应平台文件，也可以自行构建：

```bash
pnpm install
pnpm package:release
```

Windows x64、Linux x64、macOS Intel 和 macOS Apple Silicon 产物生成在 `core/dist/bin/`。运行后，程序会在可执行文件同级创建 `data/` 目录。

Linux 和 macOS 首次运行可能需要添加执行权限：

```bash
chmod +x ./qq-farm-bot
./qq-farm-bot
```

## 首次使用

1. 打开 Web 面板，使用 `admin` / `admin` 登录。
2. 进入“设置 → 系统设置”修改管理员密码。
3. 如需使用 QQ 扫码登录：启动 NapCat（本机 Docker 容器，WebUI `127.0.0.1:6099`、OneBot `127.0.0.1:13300`），再启动 [qq-miniapp-auth](https://github.com/asfas31/qq-farm-bot/tree/main/miniapp-auth)，并在“登录设置”开启 QQ 扫码，填入其接口地址和 `API_SIGNING_SECRET`。
4. 如需使用 QQ 自动抓包登录：启动 `qq-capture` 网关，在“登录设置”开启并填写 `http://127.0.0.1:8080`，手机安装 CA 证书后按弹窗显示的代理地址连接。两种方式可同时开启。
5. 在设置页添加游戏账号，可使用有效 Code、微信扫码、QQ 扫码或 QQ 自动抓包登录；用户账号由管理员用卡密开通或续期。
6. 为账号配置种植、自动化和好友策略，并按需设置实例级下线提醒。
7. 启动账号，在概览页确认连接状态、农场数据和实时日志。

Code 具有时效性；登录失败时应先重新获取 Code 或重新扫码。QQ 客户端被挤下线后，官方“重新登录”会签发新的 Code；可启动 QQFarmCodeHelper 的标准获取模式并开启自动同步，再点击官方“重新登录”，Helper 会更新匹配账号的 Code 并重新启动远程账号。协议监听模式只落盘抓包，永远不会自动上传 Code。

QQ 扫码登录依赖外部 [qq-miniapp-auth](https://github.com/asfas31/qq-farm-bot/tree/main/miniapp-auth) 服务。登录设置中的 NapCat 接口地址需填写该服务的可访问地址，NapCat 接口签名需与其 `API_SIGNING_SECRET` 配置一致；两者会保存在本机数据目录中，由后端调用外部服务时读取。QQ 扫码登录默认关闭，开启前必须同时配置接口地址和签名。

## 配置说明

### 环境变量

| 变量 | 默认值 | 适用范围 | 说明 |
| --- | --- | --- | --- |
| `ADMIN_PORT` | `3007` | 源码、二进制 | Web 面板监听端口；Compose 容器内固定为 `3007` |
| `PORT` | `3007` | Docker Compose | 宿主机映射端口，从根目录 `.env` 读取 |
| `TZ` | `Asia/Shanghai` | Docker Compose | 容器时区 |
| `NODE_ENV` | `production` | Docker | Compose 当前固定为生产环境 |
| `LOG_LEVEL` | `info` | 后端 | 服务端日志级别 |
| `QQ_CAPTURE_API_URL` | 空 | 后端 | QQ 抓包网关地址，登录设置里的地址优先 |
| `QQ_CAPTURE_SESSION_TTL_MS` | `1800000` | 后端 | 抓包会话本地记录保留时间 |

管理员账号不通过环境变量初始化。首次运行会自动创建 `admin` / `admin`，之后的管理员凭据保存在数据目录的 `admin.json` 中。项目不提供注册或新增管理员功能。

### 种植策略

| 策略值 | 面板名称 | 行为 |
| --- | --- | --- |
| `preferred` | 优先种植种子 | 优先使用指定种子，不可用时自动回退 |
| `level` | 最高等级作物 | 优先选择当前可种植的高等级作物 |
| `max_exp` | 最大经验/时 | 按单位时间经验选择，默认策略 |
| `max_fert_exp` | 最大普通肥经验/时 | 按普通肥条件下的单位时间经验选择 |
| `max_profit` | 最大净利润/时 | 按单位时间净利润选择 |
| `max_fert_profit` | 最大普通肥净利润/时 | 按普通肥条件下的单位时间净利润选择 |
| `bag_priority` | 背包种子优先 | 先按优先级消耗背包种子，再使用回退策略 |

### 施肥模式

| 模式值 | 面板名称 | 行为 |
| --- | --- | --- |
| `none` | 不施肥 | 新账号默认值，关闭自动施肥 |
| `smart` | 智能施肥（普通 + 有机催熟） | 常规使用普通肥，有机肥只在临近成熟时使用 |
| `both` | 普通 + 有机 | 同时使用普通肥和有机肥 |
| `normal` | 仅普通化肥 | 只使用普通化肥 |
| `organic` | 仅有机化肥 | 只使用有机化肥 |
| `normal_ripen` | 仅普通化肥催熟 | 只在临近成熟时用普通肥，播种后不提前施肥 |
| `organic_ripen` | 仅有机化肥催熟 | 只在临近成熟时用有机肥，播种后不提前施肥 |

已保存的施肥策略和催熟秒数保持不变。催熟策略共用土地范围和成熟时间阈值（默认 300 秒）。两个「仅催熟」策略每季独立判断，不受「多季补肥」开关影响；每次巡田最多发一条批量施肥请求。巡田施肥成功后复查一次土地，已经成熟的作物当轮收获，未成熟的留给下次巡田。手动施肥不受自动施肥策略限制。

### 图鉴配置

图鉴使用 `core/src/gameConfig/Illustrated.json` 和 `core/src/gameConfig/BuffCfg.json` 两份游戏配置：

| 配置 | 字段 | 说明 |
| --- | --- | --- |
| `Illustrated.json` | `param` | 与图鉴协议返回的果实 ID 对应 |
| `Illustrated.json` | `type` | 果实分类，包括普通果实、黄金果实、活动果实和装扮果实 |
| `Illustrated.json` | `illustrated_type` | 区分普通图鉴和超变图鉴 |
| `Illustrated.json` | `sort` | 图鉴中的展示顺序 |
| `BuffCfg.json` | `source_type` | 超变图鉴只展示 `超变升级`，隐藏 `活动加成` |
| `BuffCfg.json` | `source_param` | 触发该属性加成的图鉴等级 |
| `BuffCfg.json` | `attr_id` | 属性加成名称 |
| `BuffCfg.json` | `attr_value` | 大于 `10` 时为触发概率，小于 `10` 时为数量 |

概率值按千分值转换为百分比展示，例如 `100` 显示为 `10%`、`500` 显示为 `50%`；数量值直接展示，例如 `2` 显示为 `数量 +2`。当前加成会按属性名称取当前等级已生效的最新配置。

## 数据与备份

| 运行方式 | 数据位置 |
| --- | --- |
| 源码运行 | `core/data/` |
| 二进制运行 | 可执行文件同级的 `data/` |
| Docker | `/app/core/data`，映射到 `qq-farm-data` 命名卷 |

管理员凭据、游戏账号、配置、活动状态和日志都属于运行数据。升级、迁移或重新部署前，建议先停止服务并备份整个数据目录或 Docker 命名卷，而不是只复制单个 JSON 文件。

游戏账号按 `ownerId` 归属到管理员或具体用户，没有数量上限；普通用户只能访问自己名下的账号。全局通知渠道下发管理员全量汇总，用户自建的 QQ 机器人绑定只推送该用户自己的账号。神秘商人的到货和自动购买提醒还需在对应账号的「自动控制」中开启。卡密、卡池、用户表和推送绑定都存放在 `core/data/`，属于必须备份的运行数据。

## 抓包服务

`qq-capture/` 是独立的 Go 抓包网关，用于抓 QQ 农场登录 Code 与好友 GID。它以 MITM 代理方式运行，不依赖 MySQL/Redis；面板在 `http://<公网IP>:8080`，每个会话占用一个代理端口（默认 `5000-5099`）。

```bash
# 交叉编译 Linux amd64（在装有 Go 的机器上）
cd qq-capture
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags '-s -w' -o qq-capture-linux-amd64 .

# 服务器：/opt/qq-capture/qq-capture + /etc/qq-capture/qq-capture.env
# PUBLIC_HOST=<公网IP>  HTTP_PORT=8080  PROXY_BASE_PORT=5000  CERT_DIR=/var/lib/qq-capture/certs
sudo systemctl enable --now qq-capture
curl -fsS http://127.0.0.1:8080/api/health
```

首次启动生成 CA 证书到 `CERT_DIR`，客户端需在手机上安装该证书；证书目录必须持久化，升级时不要覆盖。云服务器安全组与系统防火墙需放行 `8080` 和 `5000-5099`。详细部署见 `qq-capture/README-DEPLOY.md`。

面板「设置 → 登录设置」开启「QQ自动抓包登录」并填写抓包服务地址（同机部署填 `http://127.0.0.1:8080`）后，添加账号弹窗会多出「QQ抓包」页：下载证书、按页面显示的代理地址配置手机，抓到 Code 和好友 GID 后自动建号，好友 GID 直接写入已知好友列表。抓包会话由服务端持有，网关地址不暴露给浏览器。

## 服务器部署形态（本人实例）

实例运行在 `42.192.212.243`（Ubuntu + systemd），源码目录 `/opt/qq-farm-bot`。服务划分：

| 服务 | 形式 | 监听 | 说明 |
| --- | --- | --- | --- |
| `qq-farm-bot` | systemd | `0.0.0.0:3007` | Web 面板、后端 API、账号 Worker |
| `qq-miniapp-auth` | systemd | `127.0.0.1:8787` / `9010` | QQ 扫码桥接与小程序授权 |
| `qq-capture` | systemd + Go 二进制 | `8080`、`5000-5099` | QQ 自动抓包网关 |
| `napcat-qq` | systemd 单元管理 Docker 容器 | `127.0.0.1:6099` / `13300` / `3001` | NapCat 登录内核（镜像 `mlikiowa/napcat-docker:v4.18.28`） |

关键路径：运行配置 `/opt/qq-farm-bot/core/data/store.json`；桥接配置 `/opt/qq-farm-bot/miniapp-auth/.env`；抓包配置 `/etc/qq-capture/qq-capture.env`；CA 证书 `/var/lib/qq-capture/certs`；NapCat 数据 `/opt/napcat/{config,QQ,plugins,cache}`。

`miniapp-auth` 的 `API_SIGNING_SECRET` 必须与面板 `napCatSignature` 一致；`NAPCAT_WEBUI_TOKEN` 来自 `/opt/napcat/config/webui.json`，`NAPCAT_API_URL` 指向 `127.0.0.1:13300`（宿主机 3000 已被 nginx 占用）。`QR_REINIT_COMMAND=sudo systemctl restart napcat-qq`，已配 sudoers 免密，供取码卡死时硬重启内核。

systemd 模式下网页只能拉代码，更新顺序是：检查更新 → 仅拉取代码 → 终端执行 `NODE_OPTIONS=--max-old-space-size=1536 pnpm build` → 点面板「重启服务」。检查与拉取已内置 GitHub 直连和镜像回退，推送仍走 `origin`。

## 项目结构

```text
qq-farm-bot/
├── core/                  # Node.js 后端、账号 Worker 与协议实现
│   ├── src/
│   │   ├── controllers/   # Web API 与鉴权路由
│   │   ├── core/          # 单账号 Worker 与任务调度
│   │   ├── runtime/       # 多账号运行时和状态同步
│   │   ├── session/       # 会话宿主、连接接管与本地通信
│   │   ├── services/      # 农场、好友、图鉴、活动、商城、微信登录等业务
│   │   ├── proto/         # Protocol Buffers 定义
│   │   ├── gameConfig/    # 作物、道具、等级、图鉴与属性加成等游戏配置
│   │   └── models/        # 超级管理员、游戏账号与配置持久化
│   └── data/              # 源码模式运行数据
├── web/                   # Vue 3 Web 面板
│   ├── src/components/    # 农场、图鉴、背包、任务、活动与基础组件
│   ├── src/stores/        # Pinia 状态管理
│   ├── src/views/         # 各功能页面
│   └── dist/              # 前端构建产物
├── docs/                  # 项目专题文档
├── packages/session-contract/ # 本地通信、运行路径与进程锁
├── tools/                 # 发布控制、配置下载、图片下载与协议分析工具
├── qq-capture/            # Go 抓包网关（登录 Code / 好友 GID）
│   ├── internal/          # MITM 代理、会话、抓包提取与 Web API
│   ├── deploy/systemd/    # systemd 单元文件
│   └── scripts/           # 打包与建库脚本
├── docker-compose.yml
├── pnpm-workspace.yaml
└── package.json
```

## 开发命令

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 构建前端并启动后端开发服务 |
| `pnpm dev:web` | 启动 Vite 前端开发服务 |
| `pnpm dev:core` | 使用 `tsx` 启动后端 |
| `pnpm lint` | 检查并自动修复前后端代码风格 |
| `pnpm -C core typecheck` | 执行后端 TypeScript 类型检查 |
| `pnpm typecheck:web` | 执行前端 TypeScript 类型检查（不参与生产启动） |
| `pnpm build:web` | 构建 Web 面板到 `web/dist/` |
| `pnpm -C web build:compressed` | 构建 Web 并额外生成预压缩 `.gz` 文件 |
| `pnpm -C web build:analyze` | 构建 Web 并生成 bundle 分析报告 |
| `pnpm build:core` | 编译后端 TypeScript |
| `pnpm build` | 构建前端和后端，复用本机已编译的文件 |
| `pnpm package:release` | 构建四个平台的独立二进制文件 |
| `pnpm -C core test` | 编译 Core 并运行抓包协议、活动和请求并发测试 |

### 清理构建产物

```bash
# Linux/macOS
bash ./clean.sh

# Windows
clean-for-pack.bat

# 保留 core/data 运行数据
clean-for-pack.bat --keep-data
```

`clean.sh` 会停止当前服务，然后删除项目根目录下除 `.git` 以外的全部文件和目录，包括源码、依赖、构建产物、运行数据以及脚本自身。该操作不可撤销，只应用于准备通过 Git 重新检出工作区的场景。

Windows 的 `clean-for-pack.bat` 会清理依赖、构建产物、覆盖率文件、日志以及 `core/data` 运行数据，适合生成不包含账号和凭据的发布目录。如需保留 `core/data`，必须显式传入 `--keep-data`。

### 抓包协议分析

```bash
# 解码指定抓包目录中的协议帧
pnpm -C core exec tsx ../tools/decode-latest-protocols.js <capture-dir>

# 检查抓包 RPC 与本地 Protobuf 定义的兼容性
pnpm -C core exec tsx ../tools/audit-capture-compatibility.js <capture-dir>
```

## 项目文档

专题说明统一收录在 [`docs/`](docs/README.md)：

- [工具脚本](docs/tools.md)
- [网络并发模型](docs/network-concurrency.md)
- [TSDK Node.js 运行约定](docs/tsdk-runtime.md)
- [配置存储、迁移与缓存](docs/config-storage.md)
- [2026-10-22 游戏版本与资源对齐](docs/game-update-20261022.md)
- [雨落成诗活动协议与实现](docs/weather-activity.md)
- [神秘商人、游戏商城与购买协议](docs/shop-protocols.md)
- [好友宠物缓存与每日同步](docs/friend-pet-cache.md)
- [个人页宠物协议](docs/pet-protocols.md)
- [图鉴、变异宝典与藏品](docs/collections-20261101.md)

## 免责声明

本项目仅供学习与研究用途。使用本工具可能违反游戏服务条款，由此产生的一切后果由使用者自行承担。

<div align="center">
  <p>如果觉得项目有用，欢迎点一个 Star。</p>
</div>
