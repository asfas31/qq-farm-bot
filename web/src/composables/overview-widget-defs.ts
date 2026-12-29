import type { OverviewWidgetDef } from './useOverviewLayout'

export const FARM_WIDGET_DEFS: readonly OverviewWidgetDef[] = [
  { id: 'hero', label: '账号与资产', desc: '等级进度、升级预测与核心资产汇总', icon: 'i-carbon-user-avatar', iconImg: '/nav-icons/farm-home.svg', defaultSpan: 12, defaultVisible: true },
  { id: 'lands', label: '农田与托管', desc: '土地成熟分布、巡查倒计时与当前种植策略', icon: 'i-carbon-sprout', iconImg: '/nav-icons/farm-land.svg', defaultSpan: 6, defaultVisible: true },
  { id: 'operations', label: '今日统计与趋势', desc: '今日动作分布与近 7 日资产变化曲线', icon: 'i-carbon-chart-area', iconImg: '/game-config/seed_images_named/seed_images/1001.png', defaultSpan: 6, defaultVisible: true },
  { id: 'inventory-pet', label: '库存与宠物', desc: '化肥、收藏点余量与守护宠物看护状态', icon: 'i-carbon-inventory-management', iconImg: '/game-config/seed_images_named/seed_images/80001.png', defaultSpan: 6, defaultVisible: true },
  { id: 'daily-tasks', label: '日常与任务', desc: '每日礼包领取进度与日常任务完成情况', icon: 'i-carbon-task-complete', iconImg: '/nav-icons/op-task.svg', defaultSpan: 6, defaultVisible: true },
  { id: 'logs', label: '运行日志', desc: '实时筛选与查阅农场操作日志', icon: 'i-carbon-document', iconImg: '/nav-icons/op-log.svg', defaultSpan: 12, defaultVisible: true },
  { id: 'career', label: '农场生涯', desc: '累计收获与互动偷取历史统计', icon: 'i-carbon-trophy', iconImg: '/game-config/seed_images_named/seed_images/3002.png', defaultSpan: 6, defaultVisible: false },
  { id: 'accounts', label: '多账号健康', desc: '跨账号在线状态与快速切换', icon: 'i-carbon-network-3', iconImg: '/activity-assets/friend-recall/icon.png', defaultSpan: 6, defaultVisible: false },
]

export const RANCH_WIDGET_DEFS: readonly OverviewWidgetDef[] = [
  { id: 'hero', label: '账号与资产', desc: '牧场等级、升级预测与货币资产汇总', icon: 'i-carbon-user-avatar', iconImg: '/nav-icons/ranch-home.svg', defaultSpan: 12, defaultVisible: true },
  { id: 'pasture', label: '牧场与巡查', desc: '在栏动物状态、牧草缺口与自动巡查倒计时', icon: 'i-farm-paw', iconImg: '/nav-icons/ranch-pasture.svg', defaultSpan: 6, defaultVisible: true },
  { id: 'operations', label: '今日统计与趋势', desc: '今日牧场动作分布与近 7 日资产变化', icon: 'i-carbon-chart-area', iconImg: '/game-config/seed_images_named/seed_images/1007.png', defaultSpan: 6, defaultVisible: true },
  { id: 'facilities-inventory', label: '设施与库存', desc: '牧草、加速桶库存与各棚舍升级容量进度', icon: 'i-farm-barn', iconImg: '/game-config/seed_images_named/seed_images/7001.png', defaultSpan: 6, defaultVisible: true },
  { id: 'daily-tasks', label: '任务与福利', desc: '牧场每日福利与日常任务完成进度', icon: 'i-carbon-task-complete', iconImg: '/nav-icons/op-task.svg', defaultSpan: 6, defaultVisible: true },
  { id: 'logs', label: '运行日志', desc: '实时筛选与查阅牧场操作日志', icon: 'i-carbon-document', iconImg: '/nav-icons/op-log.svg', defaultSpan: 12, defaultVisible: true },
  { id: 'career', label: '牧场生涯', desc: '累计主副产物收获历史统计', icon: 'i-carbon-trophy', iconImg: '/nav-icons/op-produce.svg', defaultSpan: 6, defaultVisible: false },
  { id: 'accounts', label: '多账号健康', desc: '跨账号在线状态与快速切换', icon: 'i-carbon-network-3', iconImg: '/activity-assets/friend-recall/icon.png', defaultSpan: 6, defaultVisible: false },
]

export const RESTAURANT_WIDGET_DEFS: readonly OverviewWidgetDef[] = [
  { id: 'hero', label: '账号与资产', desc: '餐厅等级、主菜系与核心资产汇总', icon: 'i-carbon-user-avatar', iconImg: '/nav-icons/restaurant-home.svg', defaultSpan: 12, defaultVisible: true },
  { id: 'slots-orders', label: '餐槽与经营', desc: '主配餐余量进度、待处理订单与一键上菜补货', icon: 'i-carbon-restaurant', iconImg: '/nav-icons/restaurant-hall.svg', defaultSpan: 6, defaultVisible: true },
  { id: 'tasks-gifts', label: '任务与活动', desc: '餐厅任务、每日礼包、外卖道具与活动领奖速览', icon: 'i-carbon-task-complete', iconImg: '/nav-icons/op-task.svg', defaultSpan: 6, defaultVisible: true },
  { id: 'staff-study', label: '员工与偷师', desc: '店铺在职员工、兼职工资与好友偷师状态', icon: 'i-carbon-events', iconImg: '/nav-icons/restaurant-staff.svg', defaultSpan: 6, defaultVisible: true },
  { id: 'research-decor', label: '研发与装修', desc: '菜谱掌握进度、当前研发队列与餐厅评分等级', icon: 'i-carbon-chemistry', iconImg: '/nav-icons/restaurant-recipe.svg', defaultSpan: 6, defaultVisible: true },
  { id: 'logs', label: '运行日志', desc: '实时筛选与查阅餐厅操作日志', icon: 'i-carbon-document', iconImg: '/nav-icons/op-log.svg', defaultSpan: 12, defaultVisible: true },
  { id: 'accounts', label: '多账号健康', desc: '跨账号在线状态与快速切换', icon: 'i-carbon-network-3', iconImg: '/activity-assets/friend-recall/icon.png', defaultSpan: 6, defaultVisible: false },
]
