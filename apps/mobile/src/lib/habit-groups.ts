export type HabitPeriodKey = "morning" | "day" | "evening" | "any";

export const HABIT_PERIOD_META: { key: HabitPeriodKey; label: string; range: string }[] = [
  { key: "morning", label: "早晨", range: "05:00–12:00" },
  { key: "day", label: "白天", range: "12:00–18:00" },
  { key: "evening", label: "晚上", range: "18:00–次日 05:00" },
  /** 「未设时间」不展示时段说明，避免和标题重复 */
  { key: "any", label: "未设时间", range: "" },
];

/** HH:MM → 当天分钟数；非法返回 null */
function minuteOf(remindStart: string | null | undefined): number | null {
  if (typeof remindStart !== "string") return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(remindStart.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(min) || h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/** 时间段归属：05:00–11:59 早晨 / 12:00–17:59 白天 / 18:00–04:59 晚上 */
export function habitPeriodOf(remindStart: string | null | undefined): HabitPeriodKey {
  const minutes = minuteOf(remindStart);
  if (minutes === null) return "any";
  if (minutes >= 5 * 60 && minutes < 12 * 60) return "morning";
  if (minutes >= 12 * 60 && minutes < 18 * 60) return "day";
  return "evening";
}

/**
 * 习惯按一天中的时间分组；组内按 remindStart 升序、同时间按 sortOrder。
 * 没有 remindStart 的统一进「未设时间」，不伪造时间。
 */
export function groupHabitsByPeriod<T extends { remindStart?: string | null; sortOrder?: number }>(
  habits: readonly T[]
): { key: HabitPeriodKey; label: string; range: string; items: T[] }[] {
  const buckets = new Map<HabitPeriodKey, T[]>();
  for (const key of HABIT_PERIOD_META.map((m) => m.key)) buckets.set(key, []);
  for (const h of habits) buckets.get(habitPeriodOf(h.remindStart))?.push(h);

  const sortValue = (h: T) => minuteOf(h.remindStart) ?? Number.MAX_SAFE_INTEGER;
  return HABIT_PERIOD_META.map((meta) => ({
    ...meta,
    items: [...(buckets.get(meta.key) ?? [])].sort(
      (a, b) => sortValue(a) - sortValue(b) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    ),
  })).filter((g) => g.items.length > 0);
}
