/** 管理页通用格式化 / 文件与剪贴板工具。与业务状态解耦，便于单独测试。 */

export function formatTime(value: number): string {
  if (!value)
    return '永久'
  const date = new Date(value)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** now 显式传参，避免页面久开时剩余天数不刷新。 */
export function daysLeft(value: number, now: number = Date.now()): string {
  if (!value)
    return '永久'
  const diff = value - now
  if (diff <= 0)
    return '已到期'
  return `${Math.ceil(diff / 86400000)} 天`
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  }
  catch {
    // 非安全上下文下 clipboard API 不可用，保留 execCommand 回退。
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  }
}

export function downloadText(filename: string, text: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([`\uFEFF${text}`], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function csvCell(value: unknown): string {
  return `"${String(value == null ? '' : value).replace(/"/g, '""')}"`
}

export function exportCsv(filename: string, header: string[], rows: string[][]): void {
  const csv = [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n')
  downloadText(filename, csv, 'text/csv;charset=utf-8')
}

export function timestampedName(prefix: string, ext: string): string {
  const stamp = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${prefix}-${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}.${ext}`
}
