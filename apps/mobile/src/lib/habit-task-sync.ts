import { apiGetJson, apiRequest } from "@/lib/api-request";
import { habitCompletionValue, linkedHabitNameOf } from "@/lib/today-plan";
import { todayISOInZone } from "@learn-workbench/shared/domains";
import type { Habit } from "@learn-workbench/shared/schemas";

/**
 * 任务页勾选「[习惯] X」时，把对应习惯同步到今天。
 *
 * 今日页已经在 hook 里有本地乐观状态；任务页没有习惯列表，所以这里按需拉一次。
 * 失败静默：任务本身已进同步队列，不能因为习惯接口抖动再把任务回滚。
 */
export async function syncLinkedHabitForTask(
  token: string | null | undefined,
  title: string,
  done: boolean
): Promise<void> {
  const name = linkedHabitNameOf(title);
  if (!name || !token) return;

  const habitsRes = await apiGetJson<{ habits?: Habit[] }>("/api/habits", { token });
  if (!habitsRes.ok || !habitsRes.data) return;
  const habit = (habitsRes.data.habits ?? []).find((h) => h.name === name);
  if (!habit) return;

  const today = todayISOInZone();
  if (!done) {
    await apiRequest("/api/habits/logs?habitId=" + habit.id + "&date=" + today, {
      method: "DELETE",
      token,
    });
    return;
  }

  await apiRequest("/api/habits/logs", {
    method: "POST",
    token,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ habitId: habit.id, date: today, value: habitCompletionValue(habit) }),
  });
}
