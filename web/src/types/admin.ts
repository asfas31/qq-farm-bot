/** 卡密管理页共享的数据模型。字段以后端实际下发为准。 */

export interface CardKeyUsedBy {
  userId: string
  username: string
  at: number
}

export interface CardKeyItem {
  id: string
  code: string
  days: number
  maxUses: number
  uses: number
  remaining: number
  note: string
  status: 'active' | 'used' | 'disabled' | 'expired'
  createdAt: number
  expiresAt: number
  createdBy?: string
  usedBy: CardKeyUsedBy[]
}

export interface UserItem {
  id: string
  username: string
  role: 'user'
  createdAt: number
  expiresAt: number
  enabled: boolean
  accountCount: number
  lastLoginAt?: number
  cardKeyId?: string
  note?: string
}

export interface OverviewData {
  cardkeys: { total: number, active: number, used: number, disabled: number, expired: number, registers: number }
  users: { total: number, active: number, expired: number, disabled: number }
  freeClaim: { total: number, today: number, lastClaimAt: number, poolAvailable: number }
}

export interface FreeClaimConfig {
  enabled: boolean
  days: number
  maxUses: number
  cooldownHours: number
  dailyLimit: number
  powDifficulty: number
  note: string
  updatedAt: number
}

export interface ClaimRecord {
  ip: string
  at: number
  code: string
  days: number
  identity?: string
}

export const CARD_KEY_STATUS_TEXT: Record<string, string> = {
  active: '可用',
  used: '已用完',
  disabled: '已禁用',
  expired: '已过期',
}
