export interface PasswordStrength {
  /** 0 弱 / 1 中 / 2 强 */
  score: 0 | 1 | 2
  label: string
  /** 给用户的建议（只提示，不拦截提交） */
  tip: string
  percent: number
}

/**
 * 密码强度评估：只用来「提示尽量使用复杂密码」，不做任何强制校验。
 * 后端只要求长度 6~128 位，大小写、数字、符号都不强制。
 */
export function passwordStrength(pw: string): PasswordStrength {
  const v = String(pw || '')
  if (!v)
    return { score: 0, label: '', tip: '', percent: 0 }
  const kinds = [/[a-z]/.test(v), /[A-Z]/.test(v), /\d/.test(v), /[^A-Za-z0-9]/.test(v)].filter(Boolean).length
  let score: 0 | 1 | 2 = 0
  if (v.length >= 8 && kinds >= 3)
    score = 2
  else if (v.length >= 6 && kinds >= 2)
    score = 1
  if (score === 0)
    return { score, label: '弱', tip: '密码较简单，建议混合使用大小写字母、数字和符号（不强制，可直接用）', percent: 33 }
  if (score === 1)
    return { score, label: '中', tip: '建议再加一个符号或把长度加到 8 位以上，更安全（不强制）', percent: 66 }
  return { score, label: '强', tip: '复杂度不错', percent: 100 }
}
