<div align="center">

# QQ Farm Bot · 微信自动刷新合并版

**多账号 QQ / 微信农场自动化 + Web 控制面板**

基于 [muyuewang/qq-farm-bot-404](https://github.com/muyuewang/qq-farm-bot-404) 与上游 [liyangpengs/qq-farm-bot](https://github.com/liyangpengs/qq-farm-bot) 持续合并维护：保留微信凭证保活、自动刷新 Code 与掉线重登等增强，并按需补齐**多用户卡密、安全管理、免费领取活动、QQ 机器人通知**等能力。

[![仓库](https://img.shields.io/badge/GitHub-asfas31%2Fqq-farm-bot-181717?logo=github)](https://github.com/asfas31/qq-farm-bot)
[![Node.js](https://img.shields.io/badge/Node.js-20.19%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Vue](https://img.shields.io/badge/Vue-3.5-42b883?logo=vuedotjs&logoColor=white)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ed?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![QQ 客户端](https://img.shields.io/badge/QQ%20客户端-1.18.3.29__20261223-12b7f5)](https://github.com/asfas31/qq-farm-bot)
[![微信客户端](https://img.shields.io/badge/微信客户端-1.18.3.29__20261223-07c160)](https://github.com/asfas31/qq-farm-bot)

</div>

> [!IMPORTANT]
> 首次启动会创建默认管理员 `admin` / `admin`，Web 面板默认端口为 **`3007`**。对外部署后请立即修改密码，并避免将未加防护的管理端口直接暴露到公网。

## 项目亮点

- 🌱 **双端协议支持**：QQ 与微信游戏协议版本均为 `1.18.3.29_20261223`，两端独立维护版本配置、TSDK 与 WASM 校验。
- 🔄 **微信凭证保活**：旧格式微信账号每 30 分钟续期凭证、默认每 60 分钟换码；多渠道规范凭据复用上游续期策略，应用宝2在线仅续期 token。
- 🧩 **独立会话宿主**：`qq-farm-bot` 与 `session-host` 双服务架构。后端重启接管会话不换 Code；显式扫码、定时换码或掉线恢复才会新建游戏连接。
- 👥 **多用户与卡密**：超级管理员 + 卡密注册的普通用户；账号按归属隔离，支持卡密生成与续期、用户启停、免费领取活动（与「卡密管理」共用同一份卡密）。
- 🛡️ **安全管理**：IP 封禁、安全日志、登录失败与注册审计。
- 🔔 **消息通知**：支持 QQ 官方机器人（Markdown 卡片 + HTML 样式预览）等渠道；上线、登录失效、账号到期、余额流水、免费领取、安全告警等事件可分级推送；掉线自动生成二维码并推送，可点击面板内二维码卡片直接查看。
- 📱 **移动端友好**：统一暖白液态玻璃界面，PC 固定侧栏，移动端顶部栏 + 底部导航，已完成手机端输入与表格适配。

## 界面预览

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

## 目录

- [项目亮点](#项目亮点)
- [界面预览](#界面预览)
- [更新记录](#更新记录)
- [功能特性](#功能特性)
- [快速开始](#快速开始)
- [首次使用](#首次使用)
- [配置说明](#配置说明)
- [数据与备份](#数据与备份)
- [项目结构](#项目结构)
- [开发命令](#开发命令)
- [项目文档](#项目文档)
- [免责声明](#免责声明)

## 更新记录

### 2026-12-28

- 新增**餐厅经营工作空间**（来源 [602832789/qq-farm-bot](https://github.com/602832789/qq-farm-bot) v1.4.2）：支持餐厅场景（场景 3）登录与协议、餐厅概览 / 个人 / 菜谱 / 员工 / 装修 / 好友 / 商城页面（`/api/restaurant/page`、`/api/restaurant/action`、`/api/restaurant/events/claim`），并提供订单上菜结账、补货、研发、学艺、工资、雇佣、外卖、活动领奖、餐厅任务、每日礼包、装修与皮肤等 12 个自动化开关（**全自动脚本默认全部开启**，可在「设置 → 账号设置 → 餐厅」一键全开/全关或逐项关闭）；同步更新 `restaurantpb.proto`、餐厅配置数据（rstconfig、ItemUseConfig）、场景登录回包校验与活动场景 3 的通用任务/邀请礼协议。
- 新增**餐厅活动插件**（来源 [afishonly/farm-plugins](https://github.com/afishonly/farm-plugins)）：面板新增「餐厅」页，加载 `core/plugins/` 下的餐厅插件——**餐厅相聚**（邀新档位展示）、**开业大吉**（自动领取任务与套装里程碑奖励）、**爆单计划**（自动领取每日任务积分与免费档奖励，进阶付费不买）；新增通用活动插件宿主（worker 侧插件自动化 + worker API 转发、主进程 provider/路由注册、`/api/plugins` 列表、`/plugins/<slug>/` 前端静态模块与 `PluginPanelHost` 挂载、自动化开关存入账号配置）。
- 新增**多用户与卡密系统**：卡密注册 / 登录 / 续期；管理员端卡密管理、用户管理；普通用户只能看到并操作自己名下的游戏账号（`ownerId` 隔离）。
- 新增**安全管理**：用户 IP 管理（封禁 / 解封）、安全日志、**免费领取活动**（登录页领取卡片、领取二维码、领取记录、领取池）。免费领取与「卡密管理」共用同一份卡密：优先发放领取池里的卡密，池空时从卡密管理里未使用的可用卡密按生成先后发放，不再单独生成新卡密。
- 新增**QQ 机器人消息通知**：管理员与普通用户均可使用，普通用户在「离线设置」中绑定自己的渠道并分别开关事件；支持卡片样式预览、测试消息、每日播报；新增「流水推送」事件；推送按账号归属路由，互不干扰。
- 新增**掉线守护与扫码二维码链路**：watchdog 检测掉线后生成登录二维码并推送卡片，可通过公网链接或面板「安全管理」页顶部的二维码卡片直接用手机扫码。
- 手机端界面优化：输入控件字号、触控尺寸、横向滚动与弹窗层级适配；QQ 扫码登录后可自动启动账号。

### 2026-12-27

- 合并上游 `muyuewang/qq-farm-bot-404` 至 `000581ee`：新增雪乡围炉祈愿、兑换与分享，琼酿换万金、宠物看护、动物培育所、牧场装扮及闪耀/巨大图鉴策略。
- 合并限时商城、神秘商人筛选与余额提醒、稀有商店广告失败退避、背包智能种植、密友帮收帮种、日常自动开礼包和牧场集市折扣功能。
- 合并 iPhone Safari 空白 / 账号菜单、背包批量锁定、牧场好友开关持久化、旅行心跳超时、好友亲密度与牧场等级排序等修复。
- 双端客户端同步至 `1.18.3.29_20261223`，QQ TSDK 为 `v3.9.0.1798110877`，微信 TSDK 为 `v3.9.0.1798110183`；保留独立双端资源与校验。
- 应用宝2接入上游令牌预检与凭据轮换落盘，在线仅续期 token，避免定时换码中断连接；其他规范渠道也复用上游凭据管理，旧格式账号保留原自动刷新逻辑。所有渠道掉线重登仍由本合并版统一等待五分钟，手动停止取消自动任务，重新扫码取消旧请求。
- 保留点券商城、好友偷菜静默开关、手机账号切换、独立会话宿主和 NAS 双服务部署；修复宿主模式货币流水归因与新商城页签的合并兼容。
- 凭据业务错误仅保留阶段与数字状态码，防止服务端回包中的凭据写入日志；回归测试同步适配多渠道续期、自动化任务间隔和活动过期后的配置基线。
- 好友静默与偷菜静默的时间输入同步加宽，避免手机原生时间控件截断；商城读取刷新统一使用页底工具栏。

<details>
<summary>更早的更新记录（2026-12-16 / 12-13 / 12-11）</summary>

### 2026-12-16

- 同步扫码集成回归测试至多渠道凭据接口，更新双端客户端与 WASM 校验基线；保留旧账号自动续期轮换失败检查点的回归覆盖。
- 合并上游最新更新：新增川蜀纪行旅行活动、图鉴进度奖励、文创藏品激活与场景装扮商城；同步客户端 `1.18.1.20_20261210` 和 QQ/微信双端 TSDK。
- 合并牧场变异动物官方标识、账号设置一键应用、好友页窄屏与成熟延迟日志优化；补齐手机端账号选择下拉层级，避免被账号弹窗遮挡。
- 合并上游多渠道微信扫码和 403/-107 修复：补齐应用宝扫码会话校验、设备身份 Cookie 与本机 HAR 导入工具，扫码渠道支持切换并标注停用渠道。
- 保留微信自动刷新与旧格式凭据兼容、掉线五分钟重登、好友偷菜静默、NAS 双服务部署及 NAS 更新包工作流；旅行活动下线时不再运行对应自动化。

### 2026-12-13

- 修复微信扫码回调 HTTP 403 时只显示状态码的问题：增加有限长度的服务端错误详情并隐藏常见凭据字段；后台提示可区分授权回调 403 与 refresh_token -109。
- 保留此前微信自动刷新、好友偷菜静默和上游好友功能。

### 2026-12-11

- 新增好友自动偷菜独立静默时间段和开关，可跨午夜；默认关闭，预设 23:00–07:00，按系统时区生效。入口：设置 → 账号设置 → 偷菜。
- 合并上游密友自动领奖与放道具、冬至/小寒/腊八/大寒题库、设置保存及通知推送修复（4babe39f）。
- 保留微信自动刷新、掉线默认五分钟重登、手机账号切换及点券商城。

</details>

## 功能特性

### 多用户与卡密

- 超级管理员不通过环境变量初始化；首次运行自动创建 `admin` / `admin`，之后保存在数据目录 `admin.json` 中。
- 管理员可在「卡密管理」生成卡密（天数、可用次数、备注），用于普通用户注册或续期；卡密可停用、删除，并与「免费领取活动」共用同一份库存。
- 普通用户注册 / 登录后，只能看到并操作归属自己的游戏账号；管理员可查看全部账号。
- 「安全管理」提供 IP 封禁 / 解封、安全日志（登录、注册、卡密、通知配置等操作留痕）与免费领取活动管理（活动配置、领取池、领取记录）。
- 登录密码只要求 6–128 位，不强制复杂度，输入时实时显示强度建议。

### 账号与登录

- 游戏账号可无限添加并独立运行，每个账号可单独配置种植、好友、自动化和执行间隔策略。
- 支持抓包 Code 登录、微信扫码登录（应用宝 / 应用宝2）和 QQ 扫码登录。
- 支持账号启停、状态监控、实时日志和离线提醒；QQ 扫码保存后可自动启动账号。
- 旧格式微信账号每 30 分钟续期凭证、默认每 60 分钟换码；掉线后统一等待 5 分钟尝试重登；手动停止或删除账号会取消自动任务，重新扫码的凭证优先于旧刷新请求。

### 农场自动化

- 自动收获、种植、浇水、除草、除虫、铲除和土地升级。
- 自动施肥、多季作物补肥、指定土地类型施肥和化肥自动购买。
- 支持一键务农、一键种植、一键收获、一键铲除和一键全收等面板操作。
- 支持多种种植策略、背包种子优先级、作物黑名单和执行间隔配置。
- 汇总任务、免费礼包、分享奖励、会员礼包、月卡礼包和图鉴奖励等每日状态，并按天自动处理支持的领取项。
- 上游牧场日常自动化默认开启，包含金券补栏、建筑升级及牧草购买。已有牧场账号建议首次设置 `FARM_AUTO_START=0`，登录面板检查牧场策略后再手动启动。

### 图鉴

- 在「个人 → 图鉴」中查看作物图鉴和超变图鉴的等级、进度及果实收藏状态。
- 作物图鉴按游戏配置排序展示作物，收藏奖励统一放在详情弹窗中查看。
- 超变图鉴依据 `Illustrated.json` 的 `param` 和 `type` 字段区分黄金果实、活动果实与装扮果实，不依赖果实名或协议奖励分类字段推断。
- 超变属性弹窗顶部汇总当前生效加成，等级列表展示属性名称、触发概率或数量，以及已达成状态或所需进度。
- 移动端图鉴使用四列果实布局，等级进度和弹窗样式与现有面板保持一致。

### 好友互动

- 自动访问好友、偷菜、帮忙浇水、除草除虫及放草放虫。
- 支持好友黑名单、安静时段和互动经验上限。
- 支持已知好友 GID 的批量维护、同步参数和互动记录查询。
- 好友巡查合并为单次访问：每位好友只进一次农场，一次做完帮忙（除草 / 除虫 / 浇水）、偷菜和捣乱（放草 / 放虫）。
- 好友上场宠物按天缓存：进好友农场时顺手记录，另有后台分批的每日补齐，「护主犬经验满仍帮忙」不再每轮逐个进农场试探。
- 面板可对指定好友执行单次访问或农场操作。

### 背包、商城与交易

- 查看背包，使用、出售或批量出售物品。
- 根据游戏配置判断活动区间外、活动结束后和道具过期后的物品可售状态。
- 查看神秘商人活动商品及购买状态，支持限时商城、余额提醒与广告失败退避。
- 浏览游戏商城商品、价格、折扣和限购信息，并执行购买；支持牧场集市折扣、点券商城。
- 查询种子、果实、道具和作物收益数据。

### 活动中心

- 通过活动列表协议统一展示当前活动和已结束活动；未实现详情页的活动仍会显示，但不可进入玩法页面。
- 千星游记：查看赛季与通行证进度，领取可用奖励。
- 观星礼录：查看星座进度、点亮星座并领取奖励。
- 星砂商店：查看星砂余额和活动商品，执行兑换。
- 节令活动：查看当前节令并领取开放奖励。
- 鹊桥寄情：查看筑桥阶段、领取鹊桥奖励，并向好友赠送鹊羽香囊。
- 雨落成诗：查看雷雨剩余时间和闪电变异配置，兑换或使用天气瓶，并推进气象研究节点。
- 活动快照请求采用串行和重复请求合并，避免登录或切换账号时占满游戏网关请求队列。
- 青梅酿酒活动已下线，前端不再提供入口；相关协议和实现暂时保留用于兼容。

### 餐厅经营

- 场景切换支持 **农场 / 牧场 / 餐厅** 三选一：侧栏顶部场景切换新增「餐厅」，移动端顶栏场景按钮同步支持循环切换；切到餐厅后菜单、标题和页面整体切换为餐厅工作空间（概览、餐厅个人、菜谱、员工、装修、餐厅好友、餐厅商城、餐厅活动），农场/牧场专属菜单在餐厅场景隐藏，切回农场/牧场自动回到个人页。
- 后端接入餐厅场景协议（`gamepb.restaurantpb`：Restaurant / Build / Order / Recipe / Social / Staff / Study 服务）与场景 3 `PlayerSceneLogin` 切换；首次读取时自动切到餐厅场景，操作完恢复原场景。
- 餐厅自动化在 worker 内按账号运行（默认每 300 秒检查一次，首轮约 45 秒）：上菜/结账、库存补货、研发（自动试配/揭示配方）、学艺/偷师、员工工资、雇佣、外卖使用、清理餐厅社交物品、好友餐厅互动（偷菜/帮清垃圾）、活动领奖、餐厅任务、每日礼包、装修推进、皮肤装备共 14 项默认全部开启（全自动）。其中自动补货在菜品余量 ≤ 容量×阈值（默认 20%）时自动补满餐槽，低等级餐厅功能未开启时自动冷却跳过。可在「设置 → 账号设置 → 餐厅」集中配置（支持一键全开/全关、巡查间隔秒数、补货阈值百分比），也可在「餐厅活动」页快速查看开关，均保存到账号自动化配置。
- 餐厅页面数据接口：`GET /api/restaurant/page?page=overview|recipes|staff|build|study|events|mall|items|tasks`、`POST /api/restaurant/action`、`POST /api/restaurant/events/claim`；账号未运行或餐厅未创建时返回友好提示。
- 装修自动化支持自动摆放仓库中的功能家具（桌椅 / 灶台 / 出餐台 / 学艺台，沿用同类家具所在分区与方向，只用服务端预览校验通过的坐标）、餐厅扩建、家具升级与最优皮肤自动装备；员工/装修未解锁时进入 30 分钟冷却静默跳过。

### 餐厅（活动插件）

- 菜单「餐厅」页汇总餐厅场景的限时活动插件，插件放在 `core/plugins/<slug>/`（含 `plugin.json` 与 `index.js`），启动时自动加载，前端模块与样式按插件清单挂载。
- 当前内置三款餐厅插件：**餐厅相聚**（展示邀新档位与奖励，不自动邀请真人）、**开业大吉**（任务与套装里程碑自动领取，开关 `kaiye_daji_auto_claim` 按账号保存）、**爆单计划**（每日任务积分与免费档奖励自动领取，进阶付费不买，开关 `baodan_jihua_auto_claim`）。
- 插件自动化每 10 分钟检查一次（首次延后 200 秒），活动过期自动停跑；账号未运行或未创建餐厅时面板给出提示；插件只发出与活动展示/领取相关的协议请求。

### 消息通知

- 「系统设置 → 通知设置」中可同时启用多个推送渠道，单独测试各渠道，并设置离线自动清理时间；普通用户可在「离线设置」绑定自己的推送渠道（如自己的 QQ 官方机器人）。
- 「QQ 机器人消息通知」支持精美卡片：QQ 机器人推 Markdown 卡片，同时提供 HTML 卡片样式预览；推送失败自动回退纯文本。
- 事件类型：账号上线、登录失效（需要更新 Code / 重新扫码）、账号到期、余额 / 钻石 / 点券流水推送、新用户注册、免费领取卡密、安全告警、每日定时播报。
- 推送按账号归属路由：普通用户只接收自己名下账号的事件与自己开启的事件开关，管理员通知互不影响。

### 安全管理与掉线守护

- IP 封禁列表（403 拦截被封 IP）、安全日志审计。
- 免费领取活动：支持开启 / 关闭、标题与说明、体验天数、起止时间、总配额、每 IP 限领、每用户限领、领取池优先、领取记录与重新入池；活动卡密与「卡密管理」共用同一份库存。
- 掉线守护：`qq-relogin-watchdog` 检测到账号掉线后自动生成二维码（约 2 分钟有效），推送 QQ 卡片，并同步到面板「安全管理」页顶部二维码卡片（3 秒轮询）与公网二维码链接，手机扫码即可重登。

### Web 控制面板

- 概览、个人、活动、好友、分析、神秘商人、游戏商城和设置页面。
- Socket.IO 实时状态与日志，全局使用单一暖白液态玻璃界面。
- PC 端使用固定侧栏，移动端使用顶部栏和底部导航，并针对常用操作完成响应式适配。
- 作物收益分析、策略预览、批量维护作物黑名单。
- 设置页统一管理游戏账号、自动化策略、运行环境、管理员密码、离线提醒与 QQ 机器人通知。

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

首次启动会安装构建依赖并打包前端、后端和会话宿主。默认只显示当前步骤、进度和耗时；需要查看编译器的完整输出时，在命令后加 `--verbose` 或 `-v`。再次启动可复用现有发布包。如果从旧版单进程脚本迁移，请先在旧版本运行一次原有的 `bash stop.sh`，升级后启动服务并登录账号。从这次登录开始，会话由独立宿主管理。

源码部署通过 `bash start.sh` 启动后，可以在「设置 → 系统设置 → 版本更新」检查当前分支，选择「仅拉取代码」或「拉取并更新」。只改页面时，只更新网页；只改服务端时，复用当前网页；两者都已是目标版本时直接结束。第一次从旧版升级时会先记录版本信息。构建期间可以继续使用面板。新版就绪后页面会在当前位置刷新，有未保存的设置时会先提示。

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

直接运行 `bash stop.sh` 只显示用法；`bash stop.sh host` 会关闭会话宿主及所有游戏连接。

运行数据默认位于 `core/data/`，后端日志为 `core/data/logs/service.log`，宿主日志为 `core/data/session-host/logs/service.log`。发布包保存在 `releases/`，当前版本和进程锁位于 `runtime/`。面板内主动停止账号会关闭该账号的游戏连接；宿主退出或游戏服务器结束会话后，需要按正常流程重新登录。

### Docker Compose

> [!WARNING]
> **本次 Docker 改为两个服务：`qq-farm-bot` 和 `session-host`。** 必须更新整个 Compose 项目，不要只覆盖单个容器。原 `${DATA_DIR}` 继续挂载到 `/app/core/data`，新增项目级 `qq-farm-runtime` 卷用于会话宿主状态和 IPC，请勿删除数据卷。
>
> Docker 不支持面板内自更新，仍通过重建镜像更新；面板在线更新 / 回滚仅在符合上游条件的源码服务部署中启用，跟踪本仓库 `origin/main`。

- GitHub 默认使用 `core/Dockerfile` 从源码构建，下载仓库后可直接 `docker compose build`；本地 ZIP 默认使用 `core/Dockerfile.nas` 和已编译前后端，减少 NAS 构建耗时。

**快速部署**：先停止旧容器并备份数据，复制 `.env.nas.example` 为 `.env`，把 `DATA_DIR` 改为你的宿主机数据目录。首次升级建议使用数据复制件。

```bash
docker compose build
docker compose up -d --no-build --pull never
```

管理页面默认端口为 `3007`。在「设置 → 自动控制」检查「微信自动刷新与掉线重登」；旧账号缺少凭证或授权过期时，需要重新扫码。

- [完整部署、数据迁移与回滚说明](使用说明-先看这里.md)
- [验证结果与已知限制](验证报告.md)
- [上游原项目](https://github.com/liyangpengs/qq-farm-bot)

**常用命令**：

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

默认访问 `http://<服务器 IP>:3007`。修改根目录 `.env` 中的 `PORT` 后可调整宿主机映射端口：

```dotenv
PORT=3008
TZ=Asia/Shanghai
```

Compose 分别运行 `session-host` 和 `qq-farm-bot`，通过 `qq-farm-runtime` 卷共享本地套接字；需要更换宿主镜像时，请安排账号重新登录。

Docker 数据保存在 `qq-farm-data` 和 `qq-farm-logs` 命名卷中。执行 `docker compose down` 不会删除这些卷；**不要使用 `docker compose down -v`**，除非确认要删除运行数据。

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
2. 进入「设置 → 系统设置」修改管理员密码。
3. 如需使用 QQ 扫码登录，先部署并启动 [qq-miniapp-auth](https://github.com/liyangpengs/qq-miniapp-auth) 服务，再在「设置 → 系统设置 → 登录设置」开启 QQ 扫码登录，并填写 NapCat 接口地址和接口签名。
4. 在设置页添加游戏账号，可使用有效 Code、微信扫码或 QQ 扫码登录。
5. 为账号配置种植、自动化和好友策略，并按需设置实例级下线提醒。
6. 启动账号，在概览页确认连接状态、农场数据和实时日志。
7. （可选）在「卡密管理」生成卡密用于普通用户注册 / 续期；在「安全管理」配置免费领取活动、IP 封禁与安全日志。
8. （可选）在「通知设置」或普通用户的「离线设置」中绑定 QQ 官方机器人，接收上线、失效、流水与到期提醒。

Code 具有时效性；登录失败时应先重新获取 Code 或重新扫码。QQ 客户端被挤下线后，官方「重新登录」会签发新的 Code；可启动 QQFarmCodeHelper 的标准获取模式并开启自动同步，再点击官方「重新登录」，Helper 会更新匹配账号的 Code 并重新启动远程账号。协议监听模式只落盘抓包，永远不会自动上传 Code。

QQ 扫码登录依赖外部 [qq-miniapp-auth](https://github.com/liyangpengs/qq-miniapp-auth) 服务。登录设置中的 NapCat 接口地址需填写该服务的可访问地址，NapCat 接口签名需与其 `API_SIGNING_SECRET` 配置一致；两者会保存在本机数据目录中，由后端调用外部服务时读取。QQ 扫码登录默认关闭，开启前必须同时配置接口地址和签名。

## 配置说明

### 环境变量

| 变量 | 默认值 | 适用范围 | 说明 |
| --- | --- | --- | --- |
| `ADMIN_PORT` | `3007` | 源码、二进制 | Web 面板监听端口；Compose 容器内固定为 `3007` |
| `PORT` | `3007` | Docker Compose | 宿主机映射端口，从根目录 `.env` 读取 |
| `TZ` | `Asia/Shanghai` | Docker Compose | 容器时区 |
| `NODE_ENV` | `production` | Docker | Compose 当前固定为生产环境 |
| `LOG_LEVEL` | `info` | 后端 | 服务端日志级别 |
| `FARM_AUTO_START` | `1` | 后端 | 牧场日常自动化默认开启；已有牧场账号建议首次设为 `0`，检查策略后手动启动 |

管理员账号不通过环境变量初始化。首次运行会自动创建 `admin` / `admin`，之后的管理员凭据保存在数据目录的 `admin.json` 中。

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

管理员凭据、游戏账号、卡密、用户与安全配置、配置、活动状态和日志都属于运行数据。升级、迁移或重新部署前，建议先停止服务并备份整个数据目录或 Docker 命名卷，而不是只复制单个 JSON 文件。

普通用户只能查看并操作归属自己的游戏账号（按 `ownerId` 隔离）；管理员可查看全部账号。通知类型与推送渠道默认对管理员生效，普通用户可在「离线设置」中单独配置自己的渠道与事件开关。神秘商人的到货和自动购买提醒还需在对应账号的「自动控制」中开启。

## 项目结构

```text
qq-farm-bot/
├── core/                  # Node.js 后端、账号 Worker 与协议实现
│   ├── src/
│   │   ├── controllers/   # Web API 与鉴权路由
│   │   ├── core/          # 单账号 Worker 与任务调度
│   │   ├── runtime/       # 多账号运行时和状态同步
│   │   ├── session/       # 会话宿主、连接接管与本地通信
│   │   ├── services/      # 农场、好友、图鉴、活动、商城、通知、微信登录等业务
│   │   ├── proto/         # Protocol Buffers 定义
│   │   ├── gameConfig/    # 作物、道具、等级、图鉴与属性加成等游戏配置
│   │   └── models/        # 管理员、用户、卡密、安全与配置持久化
│   └── data/              # 源码模式运行数据
├── web/                   # Vue 3 Web 面板
│   ├── src/components/    # 农场、图鉴、背包、任务、活动与基础组件
│   ├── src/stores/        # Pinia 状态管理
│   ├── src/views/         # 各功能页面
│   └── dist/              # 前端构建产物
├── docs/                  # 项目专题文档
├── packages/session-contract/ # 本地通信、运行路径与进程锁
├── tools/                 # 发布控制、配置下载、图片下载与协议分析工具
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

- [稀有商店自动购买：设置入口与执行流程](docs/rare-shop-auto-purchase.md)
- [图鉴、变异宝典与藏品](docs/collections-20261101.md)
- [工具脚本](docs/tools.md)
- [网络并发模型](docs/network-concurrency.md)
- [TSDK Node.js 运行约定](docs/tsdk-runtime.md)
- [系统配置客户端版本显示不一致与默认版本升级修复](docs/system-config-client-version-fix.md)
- [货币流水请求级显式归因与活动文案修复](docs/currency-ledger-attribution-fix.md)
- [配置存储、迁移与缓存](docs/config-storage.md)
- [好友牧场总开关持久化修复](docs/ranch-friend-master-persist-fix.md)
- [2026-10-22 游戏版本与资源对齐](docs/game-update-20261022.md)
- [扫码登录后启动窗口误报 500 修复](docs/login-startup-500-fix.md)
- [雨落成诗活动协议与实现](docs/weather-activity.md)
- [神秘商人、游戏商城与购买协议](docs/shop-protocols.md)
- [好友宠物缓存与每日同步](docs/friend-pet-cache.md)
- [个人页宠物协议](docs/pet-protocols.md)
- [口令码兑换协议与实现](docs/giftcode-20261201.md)
- [应用宝2扫码与自动续期](docs/appstore2-implementation-outline.md)（[验收与回滚手册](docs/appstore2-acceptance.md)）

## 免责声明

本项目仅供学习与研究用途。使用本工具可能违反游戏服务条款，由此产生的一切后果由使用者自行承担。

<div align="center">

如果觉得项目有用，欢迎点一个 ⭐ Star。

[⬆ 回到顶部](#qq-farm-bot--微信自动刷新合并版)

</div>
