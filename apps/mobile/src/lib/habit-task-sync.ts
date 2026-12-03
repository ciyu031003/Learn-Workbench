import { apiGetJson, apiRequest } from "@/lib/api-request";
import { useAppStore } from "@/store/app-store";
import { habitCompletionValue, linkedHabitNameOf } from "@/lib/today-plan";
import { todayISOInZone } from "@learn-workbench/shared/domains";
import type { Habit } from "@learn-workbench/shared/schemas";

/**
 * 任务页勾选「[习惯] X」时，把对应习惯同步到今天。
 *
 * 优先使用 store 里已同步的习惯，把打卡写入本地队列；只有本地没有时才按需请求接口。
 * 失败静默：任务本身已进同步队列，不能因为习惯接口抖动再把任务回滚。
 */
export async function syncLinkedHabitForTask(
  token: string | null | undefined,
  title: string,
  done: boolean
): Promise<void> {
  const name = linkedHabitNameOf(title);
  if (!name) return;
  const today = todayISOInZone();

  /** 优先用本地已同步的习惯：离线也能入队，不必先请求接口 */
  const local = useAppStore.getState().habits.find((h) => h.name === name && h.clientId);
  if (local?.clientId) {
    useAppStore.getState().setHabitLog(
      local.clientId,
      today,
      done ? habitCompletionValue(local) : 0
    );
    return;
  }

  if (!token) return;
  const habitsRes = await apiGetJson<{ habits?: Habit[] }>("/api/habits", { token });
  if (!habitsRes.ok || !habitsRes.data) return;
  const habit = (habitsRes.data.habits ?? []).find((h) => h.name === name);
  if (!habit) return;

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
