<div align="center">

# QQ Farm Bot · 农场 / 牧场 / 餐厅全自动控制台

**把重复交给脚本，把收获留给自己。**

多账号 **QQ / 微信** 农场、牧场、餐厅三位一体自动化 + Web 控制面板  
**18 项餐厅自动化默认全开** · 多用户与卡密 · 精美消息推送 · 掉线自动生成二维码 · 移动端友好

[![GitHub](https://img.shields.io/badge/GitHub-asfas31%2Fqq-farm-bot-181717?logo=github)](https://github.com/asfas31/qq-farm-bot)
[![Node.js](https://img.shields.io/badge/Node.js-20.19%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Vue](https://img.shields.io/badge/Vue-3.5-42b883?logo=vuedotjs&logoColor=white)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ed?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![Platform](https://img.shields.io/badge/Platform-Linux%20%7C%20Windows%20%7C%20macOS%20%7C%20Docker-4b5563)](#-快速开始)
[![Clients](https://img.shields.io/badge/客户端-1.18.3.29__20261223-12b7f5)](#-快速开始)

[🚀 快速开始](#-快速开始) · [✨ 功能一览](#-功能一览) · [🍽️ 餐厅自动化](#-餐厅自动化17-项默认全开) · [🖼️ 界面预览](#-界面预览) · [📝 更新记录](#-更新记录) · [❓ 常见问题](#-常见问题) · [🌐 项目官网](index.html)

</div>

> [!IMPORTANT]
> 首次启动会自动创建默认管理员 **`admin` / `admin`**，Web 面板默认端口 **`3007`**。  
> 对外部署后请第一时间修改管理员密码，且不要把未加防护的管理端口直接暴露到公网。

> **本项目基于 [muyuewang/qq-farm-bot-404](https://github.com/muyuewang/qq-farm-bot-404) 与 [liyangpengs/qq-farm-bot](https://github.com/liyangpengs/qq-farm-bot) 持续合并维护**，并集成了 [602832789/qq-farm-bot](https://github.com/602832789/qq-farm-bot) 的餐厅经营工作空间与 [afishonly/farm-plugins](https://github.com/afishonly/farm-plugins) 的餐厅活动插件。在保留微信凭证保活、自动刷新 Code、掉线重登等能力的基础上，补齐了**餐厅全场景、多用户卡密、安全管理、免费领取、QQ 机器人通知**等实用功能。

---

## 💡 为什么用这个版本

| | 你能得到什么 |
| --- | --- |
| 🍽️ | **农场 / 牧场 / 餐厅一个面板全搞定**：侧栏场景一键切换，餐厅不是只读摆设——概览、菜谱、员工、装修、好友、商城、活动全套可操作，18 项餐厅自动化默认全开 |
| 🎨 | **好看、顺手、想天天打开**：全站统一暖白液态玻璃界面，餐厅全页主题化（渐变卡片、图标块、状态胶囊、响应式布局），PC 与手机都舒服 |
| 🤖 | **真正的全自动**：上菜结账、补货、研发/加速、偷师、领工资、雇佣、信任检查应答、装修、皮肤、活动与任务领奖……设置页一键全开 / 全关 |
| 🔐 | **适合分享给朋友用**：超级管理员 + 卡密注册普通用户，账号按归属隔离；卡密可续期、可停用，免费领取活动与卡密管理共用一份库存 |
| 🔔 | **掉线也不慌**：QQ 机器人 Markdown 卡片 + HTML 预览推送；上线、失效、到期、流水、注册、安全告警分级通知；掉线自动生成二维码，手机点开就能重登 |
| 🧩 | **省心部署与更新**：源码、Docker、二进制三种方式；会话宿主让「后端重启 / 更新前端」不换 Code、不掉线；面板内在线更新与回滚 |
| 🛡️ | **安全与审计**：IP 封禁、登录/注册/卡密/敏感操作日志，密码强度实时提示 |
| 📱 | **手机也能管**：移动端顶部栏 + 底部导航，餐厅页面 390px 零横向溢出，扫码、看日志、开关自动化都方便 |

---

## 🖼️ 界面预览

> 统一暖白液态玻璃风格，餐厅工作空间在同一套设计语言下完整呈现。

|  |  |
| --- | --- |
| ![项目截图 1](https://free.picui.cn/free/2026/08/21/6a87f4e28ce59.jpg) | ![项目截图 2](https://free.picui.cn/free/2026/08/21/6a87f4e2e5557.jpg) |
| ![项目截图 3](https://free.picui.cn/free/2026/08/21/6a87f4e3780bb.jpg) | ![项目截图 4](https://free.picui.cn/free/2026/08/21/6a87f4e398c30.jpg) |

<details>
<summary>查看更多截图</summary>

|  |  |
| --- | --- |
| ![项目截图 5](https://free.picui.cn/free/2026/08/21/6a87f4e8bbbce.jpg) | ![项目截图 6](https://free.picui.cn/free/2026/08/21/6a87f4e90d06c.jpg) |
| ![项目截图 7](https://free.picui.cn/free/2026/08/21/6a87f4e95678d.jpg) | ![项目截图 8](https://free.picui.cn/free/2026/08/21/6a87f4e958eae.jpg) |
| ![项目截图 9](https://free.picui.cn/free/2026/08/21/6a87f4e91bccb.jpg) | ![项目截图 10](https://free.picui.cn/free/2026/08/21/6a87f4e355da8.jpg) |

</details>

---

## ✨ 功能一览

| 模块 | 能力 |
| --- | --- |
| 🌱 **农场** | 自动收获 / 种植 / 浇水 / 除草 / 除虫 / 铲除 / 土地升级；7 种种植策略、智能施肥、背包种子优先、作物黑名单；一键务农 / 种植 / 收获 / 铲除 |
| 🐄 **牧场** | 动物喂食、收获、补栏、牧草购买、建筑升级、实验室与装扮、宠物看护、培育所、牧场集市折扣等日常自动化（默认开启，首次可设 `FARM_AUTO_START=0` 检查策略后再启动） |
| 🍽️ **餐厅** | 概览 / 餐厅个人 / 菜谱 / 员工 / 装修 / 好友 / 商城完整页面；自动上菜结账、补货、研发、加速、偷师、工资、雇佣、信任检查应答、外卖、社交清理、进入好友餐厅蹭饭 + 帮清垃圾、每日分享礼包、活动与任务领奖、装修与皮肤，共 **18 项**（默认全开）；支持安静时段与动作间隔限速 |
| 🎉 **餐厅活动插件** | 内置 **餐厅相聚**、**开业大吉**、**爆单计划** 三个插件；通用插件宿主支持自动加载、独立开关、前端面板与定时领奖（进阶付费不买） |
| 🤝 **好友互动** | 自动拜访、偷菜、帮忙、放草放虫、亲密互动、密友帮收帮种；好友黑名单、安静时段、偷菜独立静默时段、互动经验上限；宠物按天缓存 |
| 📚 **图鉴与收集** | 作物图鉴、超变图鉴、变异宝典与藏品；图鉴奖励、永久属性加成一目了然 |
| 🛍️ **背包 / 商城 / 活动** | 背包使用与批量出售；神秘商人、限时商城、游戏商城、点券商城；旅行、节令、观星、星砂商店、雨落成诗等活动的查看与领取 |
| 👥 **多用户与卡密** | 超级管理员 + 卡密注册普通用户；卡密生成、续期、停用、删除；账号按 `ownerId` 隔离；免费领取活动与卡密管理共享库存 |
| 🔔 **消息通知** | QQ 官方机器人 Markdown 卡片 + HTML 预览、多渠道推送、测试消息、每日播报；上线 / 失效 / 到期 / 流水 / 注册 / 免费领取 / 安全告警；普通用户可绑定自己的渠道 |
| 🛡️ **安全与掉线守护** | IP 封禁 / 解封、安全日志、密码强度提示；掉线自动生成二维码并推送到 QQ 与面板「安全管理」顶部卡片，也支持公网链接手机扫码 |
| 🎛️ **Web 控制面板** | 概览、个人、活动、好友、分析、神秘商人、游戏商城、餐厅、设置；Socket.IO 实时状态与日志；主题切换、移动端适配；账号设置含**全部自动化总开关**（暂停全部自动化并暂存原开关，重新打开自动恢复）与**一键保存到所有账号**（同步全部自动化开关与种植/施肥/牧场设置并逐个回读校验，保留各账号专属好友名单/黑名单） |

---

## 🍽️ 餐厅自动化（18 项，默认全开）

入口：**设置 → 账号设置 → 餐厅**（支持一键全部开启 / 关闭、巡查间隔 30–3600 秒、补货阈值 1–100%、安静时段、动作 / 偷师间隔限速）  
默认首轮约 45 秒后执行，之后每 **300 秒**巡查一次；也可在 **餐厅活动页** 快速开关。  
开启安静时段后，安静期内默认跳过全部餐厅动作；勾选「继续照看自家餐厅」则只处理订单、补货、领奖等不耗资源项目，跳过好友互动、偷师与研发 / 雇佣 / 外卖 / 装修 / 皮肤等消耗类动作。动作间隔默认 0 秒，账号较多或常遇「网络繁忙」时可设为 2–5 秒给网关留缓冲。

> **在桌顾客与实时刷新**：顾客只在机器人停留在餐厅场景营业时才会到店。打开「我的餐厅」或餐厅概览页时，机器人会自动进入餐厅场景迎客，页面每 15 秒通过轻量订单接口（仅单次 `GetRestaurant`）刷新在桌订单，避免反复拉整套概览；失败时自动退避到 30/60 秒。关闭或隐藏页面约 75 秒后自动回到农场场景，不影响农场自动化。若不想订单被自动处理掉，可在账号设置里关闭「自动上菜 / 结账」，改为手动点按钮上菜结账。

| # | 自动化 | 说明 |
| --- | --- | --- |
| 1 | 自动上菜 / 结账 | 处理在桌订单，上菜并结账 |
| 2 | 自动补货 | 菜品余量 ≤ 容量 × 阈值（默认 20%）时自动补满餐槽（游戏币不足会冷却跳过） |
| 3 | 自动研发菜谱 | 自动试配、揭示配方并投入研发，记住已试组合避免重复 |
| 4 | 自动加速研发 | 仅对研发中且未完成的菜谱，每轮最多用 **1 个**加速道具；道具不足冷却 30 分钟，不主动发起研发 |
| 5 | 自动学艺 / 偷师 | 派往好友餐厅学习可学菜品，自动收取学成结果 |
| 6 | 自动领取员工工资 | 可领工资时自动领取 |
| 7 | 自动雇佣员工 | 有空缺且满足条件时自动雇佣 |
| 8 | 自动应答信任检查 | 仅回应好友店主已发起、待你选择的检查：按当前 `outcomes` 收益表选收益最高项；自动已读结果；不主动发起、不耗道具 |
| 9 | 自动使用外卖道具 | 优先大份（无人机 80043）→中份 80042→小份 80041，每种每次巡查使用 1 个、最多 3 个 |
| 10 | 自动清理餐厅社交物品 | 自动清理自己餐厅里到期的好友互动道具 |
| 11 | 自动好友餐厅互动（蹭饭 / 帮清垃圾） | 好友可蹭饭时通过 `VisitService.EnterScene / LeaveScene` 真正进入好友餐厅后 `moochDish` 蹭饭；可帮清垃圾时先读访客视图里的垃圾 ID 再 `cleanTrash` 清理；每轮各最多处理 12 次，单个好友失败冷却 30 分钟（非双向好友冷却 6 小时） |
| 12 | 自动领取每日分享礼包 | 每日上报餐厅分享（204 / 3001）并领取分享奖励与商城分享专属免费商品；每日只尝试一次，已领取（1009001）视为完成 |
| 13 | 自动领取活动奖励 | 开业大吉任务 / 里程碑、餐厅相聚邀请礼、成长基金等 |
| 14 | 自动领取餐厅任务 | 餐厅任务可领时自动领取 |
| 15 | 自动领取每日礼包 | 每日免费礼包自动领取 |
| 16 | 自动推进装修 | 自动摆放仓库功能家具（桌椅 / 灶台 / 出餐台 / 学艺台，服务端预览校验）、扩建、家具升级；按餐厅场景背包的美食金币余额判断，等级不足冷却 60 分钟，未解锁冷却跳过 |
| 17 | 自动装备家具皮肤 | 自动换上已拥有的更高评分皮肤 |
| 18 | 自动购买餐厅外卖 | 礼包商店 / 限时商店出现用钻石(1004)或厨神券(1036)购买的外卖道具时自动补充：钻石通道优先大份（无人机 80043）→中份→小份，厨神券通道买小份；每个通道每日最多买 1–20 份（默认 1 份），余额不足或限购自动跳过 |

**暂不自动化的项目（避免乱操作或烧资源）**：学艺台访客驱逐 / 公开（会踢掉好友学徒，保护期与学费规则未确认）、食材不足自动购买（无购买食材协议接口）。  
**餐厅活动插件**：每 10 分钟检查一次，活动过期自动停跑；不自动邀请真人，不购买进阶付费档。

---

## 🚀 快速开始

### 环境要求

| 方式 | 要求 |
| --- | --- |
| 源码运行 | Node.js **20.19+**、pnpm **10+**（推荐用 Corepack 启用） |
| Docker Compose | Docker 20+、Docker Compose 2+（镜像内置 Node 20.19.6） |
| 二进制发布版 | 无需安装 Node.js |

```bash
corepack enable
pnpm --version
```

### 方式一：源码运行（Windows / macOS，最简单）

```bash
git clone https://github.com/asfas31/qq-farm-bot.git
cd qq-farm-bot
pnpm install
pnpm dev
```

`pnpm dev` 会先构建前端再启动后端。启动后访问：

- 本机：`http://localhost:3007`
- 局域网：`http://<服务器 IP>:3007`

<details>
<summary>开发模式与只改前端 / 后端的命令</summary>

```bash
# 终端 1：前端 Vite 开发服务
pnpm dev:web

# 终端 2：后端开发服务（如由后端托管页面，先 pnpm build:web）
pnpm dev:core
```

</details>

### 方式二：Linux 服务器一键脚本（推荐长期挂机）

```bash
git clone https://github.com/asfas31/qq-farm-bot.git
cd qq-farm-bot
corepack enable
bash start.sh      # 首次自动安装依赖、构建前端/后端/会话宿主并启动
bash status.sh     # 查看运行状态
```

首次启动只显示当前步骤、进度与耗时；需要完整编译输出时加 `--verbose`。再次启动复用已有发布包。从旧版单进程脚本迁移时，请先在旧版本执行一次 `bash stop.sh`，升级后再登录账号——之后会话由独立宿主托管。

<details>
<summary>在线更新、回滚与常用脚本（后端更新不掉线）</summary>

`qq-farm-bot` 与 `session-host` 双服务架构：后端重启 / 更新时宿主保持游戏连接，后端接回原会话，**不会换 Code**；只有显式扫码、定时换码或掉线恢复才会新建游戏连接。

| 操作 | 命令 | 对在线账号的影响 |
| --- | --- | --- |
| 拉取代码并在线更新 | `git pull --ff-only` 后 `bash update.sh all` | 先构建候选版本，再切换后端与前端；宿主保持连接 |
| 只更新前端 | `bash update.sh web` | 切换页面入口，旧静态资源继续可用 |
| 只更新后端 | `bash update.sh backend` | 面板短暂停顿，宿主继续心跳 |
| 查看会话状态 | `bash status.sh --json` | 对比更新前后的 `sessionId`、`backendInstanceId` |
| 配套回退 | `bash rollback.sh all`（或 `backend` / `web`） | 切回上一版发布包，宿主保持连接 |
| 暂停 / 恢复后端 | `bash stop.sh backend` 后 `bash start.sh` | 在线账号由宿主保活 |
| 停止全部 | `bash stop.sh all` | 关闭游戏连接，下次启动需重新登录 |

- 面板内「设置 → 系统设置 → 版本更新」支持「仅拉取代码 / 拉取并更新」；构建期间面板可继续使用。
- 「历史版本与回滚」默认开启备份；批量清理会保留当前使用中的版本与旧静态资源。
- 运行数据默认在 `core/data/`；后端日志 `core/data/logs/service.log`，宿主日志 `core/data/session-host/logs/service.log`。

</details>

### 方式三：Docker Compose（NAS / 服务器）

> [!WARNING]
> 本版本 Docker 为 **`qq-farm-bot` + `session-host` 双服务**，必须更新整个 Compose 项目。原 `${DATA_DIR}` 挂载到 `/app/core/data`，新增项目级 `qq-farm-runtime` 卷保存宿主状态与 IPC，**请勿删除数据卷**。Docker 不支持面板内自更新，通过重建镜像更新。

```bash
git clone https://github.com/asfas31/qq-farm-bot.git
cd qq-farm-bot
docker compose build
docker compose up -d --no-build --pull never
```

访问 `http://<服务器 IP>:3007`（可在 `.env` 修改宿主机端口 `PORT` 与 `TZ`）。

<details>
<summary>Docker 更新、日志与数据卷说明</summary>

```bash
# 只更新应用容器，保留正在运行的会话宿主
docker compose build qq-farm-bot
docker compose up -d --no-deps qq-farm-bot

# 状态与日志
docker compose ps
docker compose logs -f

# 停止并移除容器（不会删除数据卷；不要用 down -v）
docker compose down
```

- Docker 数据保存在 `qq-farm-data`、`qq-farm-logs` 命名卷中；**不要执行 `docker compose down -v`**，除非确认要删除运行数据。
- 网络受限时可在根目录 `.env` 设置 `NPM_REGISTRY=https://registry.npmmirror.com/` 后重建；也可指定 `NODE_IMAGE`、`PNPM_VERSION`。
- 详细部署、数据迁移与回滚见 [使用说明-先看这里.md](使用说明-先看这里.md) 与 [验证报告.md](验证报告.md)。

</details>

### 方式四：二进制发布版

从 [Releases](https://github.com/asfas31/qq-farm-bot/releases) 下载对应平台文件，或自行构建：

```bash
pnpm install
pnpm package:release
```

产物在 `core/dist/bin/`（Windows x64 / Linux x64 / macOS Intel / Apple Silicon）；运行后数据目录为可执行文件同级 `data/`。Linux / macOS 首次运行：

```bash
chmod +x ./qq-farm-bot
./qq-farm-bot
```

---

## 🧭 首次使用

1. 打开面板 `http://localhost:3007`，用 **`admin` / `admin`** 登录。
2. **设置 → 系统设置** 修改管理员密码。
3. 如需 **QQ 扫码登录**：先部署 [qq-miniapp-auth](https://github.com/liyangpengs/qq-miniapp-auth)，再在「登录设置」开启 QQ 扫码并填写 NapCat 接口地址与签名（默认关闭）。
4. 添加游戏账号：填有效 Code、微信扫码或 QQ 扫码（QQ 扫码保存后可自动启动）。
5. 按需调整种植 / 牧场 / 餐厅 / 好友自动化；餐厅 18 项默认全开，也可在 **设置 → 账号设置 → 餐厅** 一键全关或逐项关闭。
6. 启动账号，在概览页确认在线状态与实时日志。
7. （可选）**卡密管理** 生成卡密给朋友注册 / 续期；**安全管理** 配置免费领取、IP 封禁与安全日志。
8. （可选）**通知设置** 或普通用户的 **离线设置** 绑定 QQ 官方机器人，接收上线、失效、流水与到期提醒。

> [!TIP]
> Code 具有时效性，登录失败先重新获取或重新扫码。QQ 客户端被挤下线后，官方「重新登录」会签发新 Code；可用 QQFarmCodeHelper 标准模式自动同步并重启远程账号。

---

## 📝 更新记录

### 2026-12-29

- **餐厅全部 UI 统一美化**：新增全局主题 `restaurant-theme.css`（基于设计变量，深浅色自适应），统一餐厅 7 页 + 活动/插件页 + 建店引导的圆角暖色卡片、渐变胶囊按钮、圆点状态徽章、渐变进度条与激活态页签；概览餐槽按未解锁 / 空闲 / 低库存 / 正常区分并显示状态胶囊，任务与活动行加图标块和「待领 / 可领」徽章，统计块加图标标签与暖色高亮；手机端 390px 零横向溢出。
- **餐厅自动化升级到 18 项**（默认全开）：新增**自动加速研发**（研发中每轮最多用 1 个道具，失败冷却 30 分钟）、**自动应答员工信任检查**（按收益表选最优、自动已读、不主动发起不耗道具）、**自动领取每日分享礼包**、**自动购买并优先使用餐厅外卖（含无人机大份）**。
- **对比上游取长补短**：吸收 602832789 v1.4.4 的 `VisitService.EnterScene / LeaveScene` 进入好友餐厅方案，**自动好友互动恢复自动蹭饭**（不再报 1054604「不在对方餐厅内」），帮清垃圾改为先读访客视图再按垃圾 ID 清理；新增**安静时段**（默认关闭，可设开始 / 结束时间与「继续照看自家餐厅」）与**动作 / 偷师间隔限速**；自动装修改为读取餐厅场景背包（美食金币余额判断更准）。
- **修复与打磨**：修复 QQ 扫码残留上一账号会话导致扫出旧账号的问题（`qq-miniapp-auth` + 后端双重防护）；自动扩建遇到等级不足（1054429）冷却 60 分钟；餐厅页面 / 操作 worker 等待超时放宽到 60 秒并合并同页并发读取，避免后台巡查占队列时误报「游戏服务响应超时」；QQ 好友列表改用 `GetGameFriends` 按场景 3 批量查询；自动研发记住试配组合；功能家具摆放 / 皮肤保存前预览校验。
- 界面细节：餐厅 18 个开关完整展示于设置卡片与活动页；餐厅设置新增安静时段与动作间隔配置。
- **账号设置增强**：新增「全部自动化总开关」，关闭时暂停该账号全部自动化并把所有开关快照存入 `automation_master_backup`，重新打开自动恢复原配置；「一键保存到所有账号」升级为同步全部自动化开关（餐厅 / 好友 / 活动 / 牧场 / 神秘商人 / 稀有商店 / 总开关等）与种植施肥、巡查间隔等设置，并逐账号回读校验；各账号专属好友 GID 列表与全局配置不被覆盖。

### 2026-12-28

- **餐厅经营工作空间**（来源 `602832789/qq-farm-bot`）：场景切换新增餐厅（农场 / 牧场 / 餐厅三选一），完整接入概览 / 个人 / 菜谱 / 员工 / 装修 / 好友 / 商城 / 活动页与协议；餐厅自动化进入「设置 → 账号设置 → 餐厅」模块。
- **餐厅活动插件**（来源 `afishonly/farm-plugins`）：餐厅相聚、开业大吉、爆单计划 + 通用插件宿主。
- **多用户与卡密**：卡密注册 / 登录 / 续期、用户与卡密管理、账号 `ownerId` 隔离；卡密管理与免费领取共用库存。
- **安全管理**：IP 封禁、安全日志、免费领取活动（登录页领取卡片、二维码、领取池与记录）；**掉线守护**自动生成二维码并推送卡片。
- **QQ 机器人消息通知**：管理员与普通用户均可使用，Markdown 卡片 + HTML 预览、流水推送、测试消息、每日播报；按账号归属路由。**流水推送每 5 分钟最多合并成一张汇总卡片**：同一接收人名下所有账号合并、同账号同币种同原因合并次数与净额，避免逐笔刷屏 99+。
- 手机端输入控件、触控尺寸、弹窗层级优化；QQ 扫码后自动启动账号。
- 修复 QQ 扫码紫色方块 / 自动登录上一个 QQ（详见 12-29 修复）。

<details>
<summary>2026-12-27 及更早更新</summary>

### 2026-12-27

- 合并上游至 `000581ee`：雪乡围炉祈愿、琼酿换万金、宠物看护、动物培育所、牧场装扮、闪耀 / 巨大图鉴策略；限时商城、神秘商人筛选与余额提醒、稀有商店广告失败退避、背包智能种植、密友帮收帮种、日常自动开礼包与牧场集市折扣。
- 双端客户端同步 `1.18.3.29_20261223`（QQ TSDK `v3.9.0.1798110877`，微信 TSDK `v3.9.0.1798110183`）；应用宝2在线仅续期 token，避免定时换码中断连接。
- 保留点券商城、好友偷菜静默、手机账号切换、独立会话宿主与 NAS 双服务部署；修复宿主模式货币流水归因与商城页签兼容。

### 2026-12-16 / 12-13 / 12-11

- 同步川蜀纪行、图鉴进度奖励、文创藏品、场景装扮商城与多渠道微信扫码；新增好友自动偷菜独立静默时间段（默认关闭，预设 23:00–07:00）。
- 修复微信扫码回调 403 只显示状态码问题（脱敏展示有限错误详情，区分回调 403 与 refresh_token -109）。

</details>

---

## ⚙️ 详细配置

### 环境变量

| 变量 | 默认值 | 适用范围 | 说明 |
| --- | --- | --- | --- |
| `ADMIN_PORT` | `3007` | 源码、二进制 | Web 面板监听端口；Compose 容器内固定 `3007` |
| `PORT` | `3007` | Docker Compose | 宿主机映射端口，从根目录 `.env` 读取 |
| `TZ` | `Asia/Shanghai` | Docker Compose | 容器时区 |
| `NODE_ENV` | `production` | Docker | Compose 固定生产环境 |
| `LOG_LEVEL` | `info` | 后端 | 服务端日志级别 |
| `FARM_AUTO_START` | `1` | 后端 | 牧场日常自动化默认开启；已有牧场账号建议首次设为 `0`，检查策略后再手动启动 |

管理员账号不通过环境变量初始化；首次运行自动生成 `admin` / `admin`，之后保存在数据目录 `admin.json`。

<details>
<summary>种植策略与施肥模式</summary>

**种植策略**

| 策略值 | 面板名称 | 行为 |
| --- | --- | --- |
| `preferred` | 优先种植种子 | 优先使用指定种子，不可用自动回退 |
| `level` | 最高等级作物 | 优先选择当前可种的高等级作物 |
| `max_exp` | 最大经验/时 | 按单位时间经验选择（默认） |
| `max_fert_exp` | 最大普通肥经验/时 | 按普通肥条件下的单位时间经验选择 |
| `max_profit` | 最大净利润/时 | 按单位时间净利润选择 |
| `max_fert_profit` | 最大普通肥净利润/时 | 按普通肥条件下的单位时间净利润选择 |
| `bag_priority` | 背包种子优先 | 先按优先级消耗背包种子，再回退 |

**施肥模式**

| 模式值 | 面板名称 | 行为 |
| --- | --- | --- |
| `none` | 不施肥 | 新账号默认，关闭自动施肥 |
| `smart` | 智能施肥（普通 + 有机催熟） | 常规普通肥，有机肥只在临近成熟时使用 |
| `both` | 普通 + 有机 | 同时使用普通肥和有机肥 |
| `normal` / `organic` | 仅普通 / 仅有机化肥 | 只用对应化肥 |
| `normal_ripen` / `organic_ripen` | 仅普通 / 仅有机化肥催熟 | 只在临近成熟时用对应化肥，播种后不提前施肥 |

两个「仅催熟」策略每季独立判断，不受「多季补肥」影响；每次巡田最多一条批量施肥请求。

</details>

---

## 💾 数据与备份

| 运行方式 | 数据位置 |
| --- | --- |
| 源码运行 | `core/data/` |
| 二进制运行 | 可执行文件同级 `data/` |
| Docker | `/app/core/data`（命名卷 `qq-farm-data`） |

管理员凭据、游戏账号、卡密、用户与安全配置、自动化配置、活动状态与日志都属于运行数据。升级、迁移或重部署前，请**停止服务并备份整个数据目录或数据卷**，不要只复制单个 JSON 文件。

普通用户只能查看并操作归属自己的游戏账号（按 `ownerId` 隔离），管理员可查看全部；通知类型与渠道默认对管理员生效，普通用户可在「离线设置」独立配置。

---

## 🗂️ 项目结构

```text
qq-farm-bot/
├── core/                      # Node.js 后端、账号 Worker 与协议实现
│   ├── src/
│   │   ├── controllers/       # Web API 与鉴权路由
│   │   ├── core/              # 单账号 Worker 与任务调度
│   │   ├── runtime/           # 多账号运行时与状态同步
│   │   ├── session/           # 会话宿主、连接接管与本地通信
│   │   ├── services/          # 农场 / 牧场 / 餐厅 / 好友 / 图鉴 / 活动 / 商城 / 通知 / 微信登录
│   │   ├── proto/             # Protobuf 协议定义
│   │   ├── gameConfig/        # 作物、道具、等级、图鉴、餐厅 rstconfig 等配置
│   │   └── models/            # 管理员、用户、卡密、安全与配置持久化
│   ├── plugins/               # 活动插件（餐厅相聚 / 开业大吉 / 爆单计划）
│   └── data/                  # 源码模式运行数据（勿提交）
├── web/                       # Vue 3 + UnoCSS 面板
│   ├── src/views/             # 农场 / 牧场 / 餐厅各页面
│   ├── src/components/        # 布局、设置、餐厅组件与插件宿主
│   ├── src/styles/            # 设计变量与 restaurant-theme.css
│   └── public/rst-assets/     # 餐厅图标与图片资源
├── docs/                      # 专题文档
├── packages/session-contract/ # 本地通信协议、运行路径与进程锁
├── tools/                     # 发布、配置下载与协议分析工具
├── docker-compose.yml
└── package.json
```

---

## 🛠️ 开发命令

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 构建前端并启动后端开发服务 |
| `pnpm dev:web` / `pnpm dev:core` | 分别启动前端 / 后端开发服务 |
| `pnpm lint` | 检查并自动修复前后端代码风格 |
| `pnpm -C core typecheck` / `pnpm typecheck:web` | 前后端 TypeScript 类型检查 |
| `pnpm build:web` | 构建面板到 `web/dist/`（内存不足可加 `NODE_OPTIONS=--max-old-space-size=1280`） |
| `pnpm build:core` | 编译后端 TypeScript |
| `pnpm build` | 构建前端和后端 |
| `pnpm package:release` | 构建四平台独立二进制 |
| `pnpm -C core test` | 编译 Core 并运行测试（含 `restaurant-core`、`automation-switch-wiring` 等） |

```bash
# 协议抓包分析（可选）
pnpm -C core exec tsx ../tools/decode-latest-protocols.js <capture-dir>
pnpm -C core exec tsx ../tools/audit-capture-compatibility.js <capture-dir>
```

> [!WARNING]
> `clean.sh` 会停止服务并删除项目根目录除 `.git` 外全部内容（含源码、构建产物、运行数据与脚本自身），**不可撤销**；`clean-for-pack.bat` 会清理 `core/data`，保留数据必须显式加 `--keep-data`。

---

## ❓ 常见问题

<details>
<summary><b>餐厅自动化在哪里开？默认开了吗？</b></summary>

在「设置 → 账号设置 → 餐厅」或餐厅活动页。18 项默认全部开启，可一键全关或单独关闭；还能调巡查间隔（默认 300 秒）、补货阈值（默认 20%）、安静时段与动作 / 偷师间隔限速。都保存在该账号的自动化配置里。
</details>

<details>
<summary><b>自动蹭饭和帮清垃圾怎么实现的？会吵到好友吗？</b></summary>

自动好友互动会通过 `visitpb.VisitService.EnterScene / LeaveScene` 临时进入好友餐厅（`global_scene_id=3, reason=2`），在场景内完成 `moochDish` 蹭饭，并在离开前调用 `cleanTrash` 帮清垃圾（先读访客视图获取垃圾 ID）；每个好友完成后立即 `LeaveScene`，整体仍由原有场景锁串行并恢复原场景。每个好友失败冷却 30 分钟、非双向好友冷却 6 小时；如果不想夜里操作，可以打开安静时段（默认关闭，可设置 01:00–07:30 之类时段并选择是否继续照看自家餐厅）。
</details>

<details>
<summary><b>为什么还有几个功能没做成自动化？</b></summary>

原则是「能安全做的先做，无法确认或可能误操作的不要」。学艺台访客驱逐 / 公开会踢掉好友学徒且保护期与学费规则未确认；食材自动购买没有对应协议接口——都不强行实现，避免烧资源或误操作。
</details>

<details>
<summary><b>重启服务会让账号掉线吗？</b></summary>

宿主模式下只重启 / 更新后端不会换 Code，账号保持在线；`bash stop.sh all` 或 `systemctl restart` 整个服务则需要正常重登。仅更新前端页面刷新即可，无需重启服务。
</details>

<details>
<summary><b>普通用户怎么注册？免费领取和卡密是什么关系？</b></summary>

管理员在「卡密管理」生成卡密，或在「安全管理 → 免费领取」配置活动。普通用户从登录页领取 / 注册，免费领取**不单独生成新卡密**：优先发领取池里的，池空时按生成先后发「卡密管理」未使用的可用卡密。
</details>

<details>
<summary><b>QQ 扫码登录怎么配置？为什么扫出来是旧账号？</b></summary>

需先部署 [qq-miniapp-auth](https://github.com/liyangpengs/qq-miniapp-auth)，在「登录设置」填写 NapCat 地址与签名并开启（默认关闭）。旧账号残留会话的问题已在服务端与本仓库双重修复（取新码前先登出残留会话，新建即确认时自动重试）；如仍异常请重启 `qq-miniapp-auth` 后重试。
</details>

---

## 📚 项目文档

专题说明收录在 [`docs/`](docs/README.md)，常用入口：

- [使用说明（部署 / 迁移 / 回滚）](使用说明-先看这里.md) · [验证报告与已知限制](验证报告.md)
- [稀有商店自动购买](docs/rare-shop-auto-purchase.md) · [图鉴、变异宝典与藏品](docs/collections-20261101.md) · [神秘商人、游戏商城与购买协议](docs/shop-protocols.md)
- [网络并发模型](docs/network-concurrency.md) · [配置存储、迁移与缓存](docs/config-storage.md) · [好友宠物缓存与每日同步](docs/friend-pet-cache.md)
- [应用宝2扫码与自动续期](docs/appstore2-implementation-outline.md)（[验收与回滚](docs/appstore2-acceptance.md)）· [Weather / 雨落成诗](docs/weather-activity.md) · [口令码兑换](docs/giftcode-20261201.md)
- 更多工具与协议说明见 [`docs/README.md`](docs/README.md)

上游参考：[muyuewang/qq-farm-bot-404](https://github.com/muyuewang/qq-farm-bot-404) · [liyangpengs/qq-farm-bot](https://github.com/liyangpengs/qq-farm-bot) · [602832789/qq-farm-bot](https://github.com/602832789/qq-farm-bot) · [afishonly/farm-plugins](https://github.com/afishonly/farm-plugins)

---

## ⚠️ 免责声明

本项目仅供学习与研究用途，不得用于商业运营或破坏游戏公平性。使用本工具可能违反游戏服务条款，账号限制、数据丢失等风险由使用者自行承担；请在了解风险的前提下自行部署与使用。

<div align="center">

**如果这个项目帮你省下了每天点点点的时间，欢迎点一个 ⭐ Star 支持一下！**

[⬆ 回到顶部](#-qq-farm-bot--农场--牧场--餐厅全自动控制台)

</div>
