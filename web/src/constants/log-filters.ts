// 运行日志的模块与事件筛选项（Dashboard 与 RunLogCard 共用，避免两处不同步）

// 日志缓存冗余上限：逐块务农日志密集，缓存比实际显示行数多，
// 保证聚合前不被截断、聚合成四条后有足够多的实际日志可显示。
export const LOG_CACHE_LIMIT = 500

export interface LogFilterOption {
  label: string
  value: string
}

// 一级模块：好友/仓库已降为「农场」下的子模块，不再单列
export const LOG_MODULES: LogFilterOption[] = [
  { label: '所有模块', value: '' },
  { label: '农场', value: 'farm' },
  { label: '牧场', value: 'ranch' },
  { label: '餐厅', value: 'restaurant' },
  { label: '任务', value: 'task' },
  { label: '通知', value: 'notification' },
  { label: '系统', value: 'system' },
]

// 二级子模块：按一级模块动态显示
export const SUBMODULES_BY_PARENT: Record<string, LogFilterOption[]> = {
  farm: [
    { label: '所有子模块', value: '' },
    { label: '好友', value: 'friend' },
    { label: '仓库', value: 'warehouse' },
    { label: '土地', value: 'land' },
    { label: '宠物', value: 'pet' },
    { label: '商城', value: 'shop' },
    { label: '活动与旅行', value: 'activity' },
  ],
  ranch: [
    { label: '所有子模块', value: '' },
    { label: '好友', value: 'friend' },
    { label: '仓库', value: 'warehouse' },
  ],
  restaurant: [
    { label: '所有子模块', value: '' },
    { label: '经营与菜谱', value: 'ops' },
    { label: '装修与皮肤', value: 'decor' },
    { label: '任务与礼包', value: 'tasks' },
    { label: '好友与偷师', value: 'social' },
  ],
}

// 子模块过滤规则：
//  - byModule：按日志 meta.module / tag 匹配（好友/仓库/活动降级为农场子模块）
//  - byEvents：按 event 白名单匹配（土地、牧场下的好友/仓库）
// 注意：日志里的 event 既有英文 code 也有中文（多为中文），两种都要能匹配
export const SUBMODULE_BY_MODULE: Record<string, string> = {
  'farm:friend': 'friend',
  'farm:warehouse': 'warehouse',
  'farm:pet': 'dog',
  'farm:shop': 'shop',
  'farm:activity': 'activity',
}
export const SUBMODULE_BY_TAG: Record<string, string> = {
  'farm:friend': '好友',
  'farm:warehouse': '仓库',
  'farm:pet': '宠物',
  'farm:shop': '商城',
  'farm:activity': '活动',
}
export const SUBMODULE_EVENTS: Record<string, string[]> = {
  'farm:land': ['farm_cycle', 'plant_seed', '土地推送通知', '种植种子', '农场循环', '铲除植物', '收获后状态分类'],
  'ranch:friend': ['ranch_cleanFriend', 'ranch_steal', 'ranch_produceFriend', '好友牧场清理', '牧场产物偷取'],
  'ranch:warehouse': ['ranch_sell', 'ranch_feed', 'ranch_open-shine-gift', '出售牧场产物', '牧场罐头喂养'],
  'restaurant:ops': ['restaurant_auto', 'restaurant_research', 'restaurant_manual', 'restaurant_busy', 'restaurant_scene_restore', '上菜', '补货', '研发', '使用外卖道具', '使用外卖', '自动巡查'],
  'restaurant:decor': ['restaurant_build', 'restaurant_skin', '自动装修', '自动皮肤'],
  'restaurant:tasks': ['restaurant_task_claim', 'restaurant_daily_gift', 'restaurant_event', '活动任务领奖', '活动档位领奖', '成长基金领奖', '餐厅相聚领奖', '活动领奖', '任务领奖', '每日礼包'],
  'restaurant:social': ['restaurant_study', 'restaurant_staff', 'restaurant_social', '偷师', '员工工资', '雇佣'],
}

// 一级模块 -> 后端 module 参数（逗号分隔支持多选）；农场需含降级为子模块的 friend/warehouse/activity
export const PARENT_MODULE_QUERY: Record<string, string> = {
  farm: 'farm,friend,close-friend,warehouse,activity,dog,shop',
  ranch: 'ranch',
  restaurant: 'restaurant',
  task: 'task',
  system: 'system',
  notification: 'notification',
}

export const LOG_EVENTS: LogFilterOption[] = [
  { label: '所有事件', value: '' },
  { label: '面板通知', value: 'notification_inbox' },
  { label: '消息推送', value: 'notification_push' },
  { label: '下线提醒', value: 'notification_offline' },
  { label: '农场巡查', value: 'farm_cycle' },
  { label: '收获作物', value: 'harvest_crop' },
  { label: '清理枯株', value: 'remove_plant' },
  { label: '种植种子', value: 'plant_seed' },
  { label: '施加化肥', value: 'fertilize' },
  { label: '土地推送', value: 'lands_notify' },
  { label: '选择种子', value: 'seed_pick' },
  { label: '购买种子', value: 'seed_buy' },
  { label: '购买化肥', value: 'fertilizer_buy' },
  { label: '开启礼包', value: 'fertilizer_gift_open' },
  { label: '获取任务', value: 'task_scan' },
  { label: '完成任务', value: 'task_claim' },
  { label: '免费礼包', value: 'mall_free_gifts' },
  { label: '分享奖励', value: 'daily_share' },
  { label: '会员礼包', value: 'vip_daily_gift' },
  { label: '月卡礼包', value: 'month_card_gift' },
  { label: '图鉴奖励', value: 'illustrated_rewards' },
  { label: '邮箱领取', value: 'email_rewards' },
  { label: '出售成功', value: 'sell_success' },
  { label: '土地升级', value: 'upgrade_land' },
  { label: '土地解锁', value: 'unlock_land' },
  { label: '好友农场巡查', value: 'friend_cycle' },
  { label: '访问好友', value: 'visit_friend' },
  { label: '牧场巡查', value: 'ranch_automation' },
  { label: '购买牧场商品', value: 'ranch_buy' },
  { label: '放养幼崽', value: 'ranch_place' },
  { label: '牧场轮养', value: 'ranch_rotation' },
  { label: '补充牧草', value: 'ranch_addGrass' },
  { label: '填充罐头', value: 'ranch_useCan' },
  { label: '牧场罐头喂养', value: 'ranch_feed' },
  { label: '牧场生产', value: 'ranch_produce' },
  { label: '牧场收获', value: 'ranch_harvest' },
  { label: '出售牧场产物', value: 'ranch_sell' },
  { label: '清理牧场', value: 'ranch_clean' },
  { label: '解锁牧场棚', value: 'ranch_activateShed' },
  { label: '升级牧场建筑', value: 'ranch_upgrade' },
  { label: '完成建筑升级', value: 'ranch_completeUpgrade' },
  { label: '领取牧场任务', value: 'ranch_claimTasks' },
  { label: '牧场成长任务', value: 'ranch_reportEntry' },
  { label: '牧场集市兑换', value: 'ranch_exchange' },
  { label: '牧场图鉴奖励', value: 'ranch_claimIllustrated' },
  { label: '牧场每日分享', value: 'ranch_claimDailyShare' },
  { label: '购买牧场罐头', value: 'ranch_buyCan' },
  { label: '牧场产物偷取', value: 'ranch_steal' },
  { label: '帮好友生产', value: 'ranch_produceFriend' },
  { label: '抚摸好友动物', value: 'ranch_stroke' },
  { label: '放生动物', value: 'ranch_release' },
  { label: '放蚊子', value: 'ranch_putMosquito' },
  { label: '好友牧场清理', value: 'ranch_cleanFriend' },
  { label: '拜访好友牧场', value: 'ranch_friend' },
  { label: '离开好友牧场', value: 'ranch_friend_leave' },
  { label: '恢复场景', value: 'ranch_scene_restore' },
  { label: '牧场任务', value: 'ranch_task_claim' },
  { label: '牧场分享礼包', value: 'ranch_daily_share' },
  { label: '牧场每日福利', value: 'ranch_daily_benefit' },
  { label: '打开闪耀礼包', value: 'ranch_open-shine-gift' },
  { label: '开启同气连枝礼包', value: 'open_companion_gift' },
  { label: '宠物旅行自动', value: '宠物旅行自动' },
  { label: '雪乡围炉自动', value: '雪乡围炉自动' },
  { label: '每日任务错峰', value: '每日任务错峰' },
  { label: '餐厅巡查', value: 'restaurant_auto' },
  { label: '餐厅研发', value: 'restaurant_research' },
  { label: '餐厅偷师', value: 'restaurant_study' },
  { label: '餐厅装修', value: 'restaurant_build' },
  { label: '餐厅皮肤', value: 'restaurant_skin' },
  { label: '餐厅任务', value: 'restaurant_task_claim' },
  { label: '餐厅每日礼包', value: 'restaurant_daily_gift' },
  { label: '餐厅活动领奖', value: 'restaurant_event' },
  { label: '餐厅员工管理', value: 'restaurant_staff' },
  { label: '餐厅社交', value: 'restaurant_social' },
  { label: '餐厅手动操作', value: 'restaurant_manual' },
  { label: '餐厅繁忙退避', value: 'restaurant_busy' },
  { label: '餐厅场景恢复', value: 'restaurant_scene_restore' },
]

export const LOG_LEVELS: LogFilterOption[] = [
  { label: '所有等级', value: '' },
  { label: '成功', value: 'success' },
  { label: '普通', value: 'info' },
  { label: '警告', value: 'warn' },
  { label: '错误', value: 'error' },
]

export function buildEventLabelMap(): Record<string, string> {
  return Object.fromEntries(LOG_EVENTS.filter(e => e.value).map(e => [e.value, e.label]))
}

// 日志的模块路径标签（一级/二级），与筛选分类保持一致
export function getModulePath(log: any): string {
  const module = String(log?.meta?.module || '')
  const event = String(log?.meta?.event || '')
  const tag = String(log?.tag || '')
  // 二级（先判事件白名单，再判降级模块）
  for (const [key, events] of Object.entries(SUBMODULE_EVENTS)) {
    if (events.includes(event)) {
      const [parent = '', child = ''] = key.split(':')
      return `${moduleLabel(parent)} / ${submoduleLabel(child)}`
    }
  }
  for (const [key, mod] of Object.entries(SUBMODULE_BY_MODULE)) {
    if (module === mod || tag === SUBMODULE_BY_TAG[key]) {
      const [parent = '', child = ''] = key.split(':')
      return `${moduleLabel(parent)} / ${submoduleLabel(child)}`
    }
  }
  if (module === 'ranch' || event.startsWith('ranch_') || tag === '牧场') return '牧场'
  if (module === 'restaurant' || event.startsWith('restaurant_') || tag === '餐厅') return '餐厅'
  if (module === 'notification' || event.startsWith('notification_') || tag === '通知') return '通知'
  if (module === 'task') return '任务'
  if (module === 'system' || tag === '系统' || tag === '错误') return '系统'
  if (module === 'friend' || module === 'close-friend' || tag === '密友') return '农场 / 好友'
  if (module === 'dog' || tag === '宠物') return '农场 / 宠物'
  if (module === 'shop' || tag === '商城') return '农场 / 商城'
  if (module === 'warehouse') return '农场 / 仓库'
  if (module === 'activity' || tag === '活动') return '农场 / 活动与旅行'
  return '农场'
}

function moduleLabel(value: string): string {
  return LOG_MODULES.find(m => m.value === value)?.label || value
}
function submoduleLabel(value: string): string {
  for (const list of Object.values(SUBMODULES_BY_PARENT)) {
    const found = list.find(s => s.value === value)
    if (found) return found.label
  }
  return value
}
