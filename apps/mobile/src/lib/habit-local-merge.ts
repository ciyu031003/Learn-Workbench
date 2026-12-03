import type { Habit, HabitLog } from "@learn-workbench/shared/schemas";
import type { LocalHabit, LocalHabitLog } from "@/store/app-store";

/**
 * 云端习惯列表 + 「本地新建但还没同步上云」的习惯。
 *
 * 为什么需要：未登录时 `/api/habits` 走匿名 scope 并返回 200 空列表，
 * 直接覆盖会把本地新建（id 为负、还在发件箱里）的习惯瞬间抹掉。
 * 规则：
 *   - 云端行永远以接口为准（含同步后的同 clientId 行）；
 *   - 只有 id < 0 且 clientId 不在云端列表里的，才作为本地球员追加；
 *   - 打卡记录按 clientId → 本地 id 映射补齐，云端打卡保持不变。
 */
export function mergeLocalOnlyHabits(
  apiHabits: readonly Habit[],
  apiLogs: readonly HabitLog[],
  localHabits: readonly LocalHabit[],
  localLogs: readonly LocalHabitLog[]
): { habits: Habit[]; logs: HabitLog[] } {
  const known = new Set(apiHabits.map((h) => h.clientId).filter((id): id is string => !!id));
  const localOnly = localHabits.filter((h) => h.id < 0 && !!h.clientId && !known.has(h.clientId));
  if (localOnly.length === 0) return { habits: [...apiHabits], logs: [...apiLogs] };

  const idByClient = new Map(localOnly.map((h) => [h.clientId as string, h.id]));
  const logs: HabitLog[] = localLogs.flatMap((l) => {
    const habitId = idByClient.get(l.habitClientId);
    return habitId === undefined ? [] : [{ habitId, logDate: l.logDate, value: l.value, note: l.note }];
  });
  return {
    habits: [...apiHabits, ...localOnly.map((h) => h as Habit)],
    logs: [...apiLogs, ...logs],
  };
}
