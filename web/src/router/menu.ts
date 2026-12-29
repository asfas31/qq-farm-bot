import type { GameScene } from '@/stores/scene'

export type MenuGroup = 'farm' | 'restaurant' | 'asset' | 'data' | 'system'

export interface MenuItem {
  path: string
  name: string
  label: string
  /** 顶栏标题下方的说明，用来说明这一页解决什么问题。 */
  description: string
  icon: string
  component: () => Promise<any>
  adminOnly?: boolean
  showInNav?: boolean
  /** 该页面属于哪些浏览场景；不填表示两个场景都显示（概览、设置这类与场景无关的页面）。 */
  scenes?: GameScene[]
  /** 侧栏分组；不填表示放在最上方的主入口区。 */
  group?: MenuGroup
}

export const MENU_GROUPS: Array<{ key: MenuGroup, label: string }> = [
  { key: 'farm', label: '农事' },
  { key: 'restaurant', label: '餐厅' },
  { key: 'asset', label: '资产' },
  { key: 'data', label: '数据' },
  { key: 'system', label: '系统' },
]

/**
 * 农场和牧场是同一个账号下的两个游戏场景，背包、商店、图鉴、好友在两边各有一套协议。
 * 这里不再单列「牧场」入口：同一个子系统长两份页面会让人分不清当前在看哪一边，
 * 改由顶部栏的场景开关整体切换，菜单跟着换，页面内部再按场景渲染对应面板。
 */
export const menuRoutes: MenuItem[] = [
  {
    path: '',
    name: 'dashboard',
    scenes: ['farm', 'ranch'],
    label: '概览',
    description: '账号运行状态、资产与实时日志',
    icon: 'i-carbon-chart-pie',
    component: () => import('@/views/Dashboard.vue'),
  },
  {
    path: 'personal',
    name: 'personal',
    scenes: ['farm', 'ranch'],
    label: '个人',
    description: '地块、背包与任务',
    icon: 'i-carbon-user',
    component: () => import('@/views/Personal.vue'),
    group: 'farm',
  },
  {
    path: 'friends',
    name: 'friends',
    scenes: ['farm', 'ranch'],
    label: '好友',
    description: '好友农场、互动记录与黑名单',
    icon: 'i-carbon-user-multiple',
    component: () => import('@/views/Friends.vue'),
    group: 'farm',
  },
  {
    path: 'pet',
    name: 'pet',
    scenes: ['farm'],
    label: '宠物',
    description: '守护伙伴与狗粮补给',
    icon: 'i-fas-paw',
    component: () => import('@/views/Pet.vue'),
    group: 'farm',
  },
  {
    path: 'activity',
    name: 'activity',
    scenes: ['farm', 'ranch'],
    label: '活动',
    description: '限时活动、进度与奖励',
    icon: 'i-carbon-gift',
    component: () => import('@/views/Activity.vue'),
    group: 'farm',
  },
  {
    path: 'restaurant',
    name: 'restaurant',
    scenes: ['restaurant'],
    label: '概览',
    description: '餐厅经营概览：等级、订单、菜谱与员工状态',
    icon: 'i-carbon-restaurant',
    component: () => import('@/views/RestaurantOverview.vue'),
    group: 'restaurant',
  },
  {
    path: 'restaurant/personal',
    name: 'restaurant-personal',
    scenes: ['restaurant'],
    label: '餐厅个人',
    description: '餐厅信息、称号、装修度与菜品展示',
    icon: 'i-carbon-user-avatar',
    component: () => import('@/views/RestaurantPersonal.vue'),
    group: 'restaurant',
  },
  {
    path: 'restaurant/recipes',
    name: 'restaurant-recipes',
    scenes: ['restaurant'],
    label: '菜谱',
    description: '菜系、菜谱研发与菜品补货上架',
    icon: 'i-carbon-catalog',
    component: () => import('@/views/RestaurantRecipes.vue'),
    group: 'restaurant',
  },
  {
    path: 'restaurant/staff',
    name: 'restaurant-staff',
    scenes: ['restaurant'],
    label: '员工',
    description: '员工雇佣、工资领取与学艺派遣',
    icon: 'i-carbon-user-multiple',
    component: () => import('@/views/RestaurantStaff.vue'),
    group: 'restaurant',
  },
  {
    path: 'restaurant/build',
    name: 'restaurant-build',
    scenes: ['restaurant'],
    label: '装修',
    description: '餐厅布局、家具升级与皮肤',
    icon: 'i-carbon-tools',
    component: () => import('@/views/RestaurantBuild.vue'),
    group: 'restaurant',
  },
  {
    path: 'restaurant/friends',
    name: 'restaurant-friends',
    scenes: ['restaurant'],
    label: '餐厅好友',
    description: '好友餐厅拜访、偷菜与互助',
    icon: 'i-carbon-user-multiple',
    component: () => import('@/views/RestaurantFriends.vue'),
    group: 'restaurant',
  },
  {
    path: 'restaurant/mall',
    name: 'restaurant-mall',
    scenes: ['restaurant'],
    label: '餐厅商城',
    description: '餐厅商城、道具与每日礼包',
    icon: 'i-carbon-shopping-cart',
    component: () => import('@/views/RestaurantMall.vue'),
    group: 'restaurant',
  },
  {
    path: 'restaurant/plugins',
    name: 'restaurant-plugins',
    scenes: ['restaurant'],
    label: '餐厅活动',
    description: '餐厅活动插件：餐厅相聚、开业大吉、爆单计划',
    icon: 'i-carbon-gift',
    component: () => import('@/views/Restaurant.vue'),
    group: 'restaurant',
  },
  {
    path: 'shop',
    name: 'shop',
    scenes: ['farm', 'ranch'],
    label: '商城',
    description: '种子、道具与装扮',
    icon: 'i-carbon-shopping-cart',
    component: () => import('@/views/Shop.vue'),
    group: 'asset',
  },
  {
    path: 'illustrated',
    name: 'illustrated',
    scenes: ['farm', 'ranch'],
    label: '图鉴',
    description: '收录进度与藏品',
    icon: 'i-carbon-book',
    component: () => import('@/views/Illustrated.vue'),
    group: 'asset',
  },
  {
    path: 'analytics',
    name: 'analytics',
    scenes: ['farm'],
    label: '分析',
    description: '作物数据与种植策略',
    icon: 'i-carbon-analytics',
    component: () => import('@/views/Analytics.vue'),
    group: 'data',
  },
  {
    path: 'currency-ledger',
    name: 'currencyLedger',
    scenes: ['farm', 'ranch'],
    label: '流水',
    description: '货币收支与产出记录',
    icon: 'i-carbon-receipt',
    component: () => import('@/views/CurrencyLedger.vue'),
    group: 'data',
  },
  {
    path: 'cardkeys',
    name: 'AdminCardKeys',
    label: '卡密管理',
    description: '卡密生成、用户与账号授权',
    icon: 'i-carbon-ticket',
    adminOnly: true,
    component: () => import('@/views/AdminCardKeys.vue'),
    group: 'system',
  },
  {
    path: 'security',
    name: 'AdminSecurity',
    label: '安全管理',
    description: '用户 IP 管理、安全日志与免费领取卡密活动',
    icon: 'i-carbon-security',
    adminOnly: true,
    component: () => import('@/views/AdminSecurity.vue'),
    group: 'system',
  },
  {
    path: 'settings',
    name: 'Settings',
    label: '设置',
    description: '账号、自动化与系统配置',
    icon: 'i-carbon-settings',
    component: () => import('@/views/Settings.vue'),
    group: 'system',
  },
]
