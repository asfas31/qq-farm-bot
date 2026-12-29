export {};

/** 解析 HH:mm 为分钟数；格式不合法返回 null。 */
export function parseRestaurantTimeToMinutes(timeStr: string): number | null {
    const match = String(timeStr || '').match(/^(\d{1,2}):(\d{1,2})$/);
    if (!match) return null;
    const hour = Number.parseInt(match[1], 10);
    const minute = Number.parseInt(match[2], 10);
    if (Number.isNaN(hour) || Number.isNaN(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return hour * 60 + minute;
}

/**
 * 计算当前系统时钟分钟数处于安静时段时距离结束还剩多少分钟。
 * 不在安静时段返回 0；开始与结束相同视为全天安静返回 Infinity（调用方按 24 小时处理）。
 */
export function restaurantQuietMinutesRemaining(startStr: string, endStr: string, clockMinutes: number): number {
    const start = parseRestaurantTimeToMinutes(startStr);
    const end = parseRestaurantTimeToMinutes(endStr);
    if (start === null || end === null) return 0;
    if (start === end) return Infinity;
    const quiet = start < end
        ? clockMinutes >= start && clockMinutes < end
        : clockMinutes >= start || clockMinutes < end;
    return quiet ? (end - clockMinutes + 1440) % 1440 : 0;
}
