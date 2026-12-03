/**
 * 今日页「计划 ↔ 习惯」的纯逻辑（零 React / 零 react-native，可直接单测）。
 *
 * 背景：新建习惯时会自动建一条「[习惯] 名称」的今日任务（v12 P1-2）。
 * 之前首页只按任务标题做去重显示，勾任务并不会写 habit_log —— 用户看到任务完成、
 * 习惯页却仍是未打卡，streak 直接断档。这里把「标题前缀 ↔ 习惯名」的解析收敛成唯一口径，
 * 让勾任务时能可靠找到对应习惯并同步打卡。
 */

/** 习惯联动任务的标题前缀（历史数据已按此格式落库，不可随意改） */
export const HABIT_TASK_PREFIX = "[习惯] ";

/** 习惯名 → 联动任务标题（新建习惯时用；去首尾空格） */
export function habitTaskTitle(name: string): string {
  return HABIT_TASK_PREFIX + String(name ?? "").trim();
}

/** 联动任务标题 → 习惯名；不是联动任务 / 名字为空 → null */
export function linkedHabitNameOf(title: string | null | undefined): string | null {
  if (typeof title !== "string" || !title.startsWith(HABIT_TASK_PREFIX)) return null;
  const name = title.slice(HABIT_TASK_PREFIX.length).trim();
  return name.length > 0 ? name : null;
}

/**
 * 一次「点按习惯」应该写入的进度。
 *
 * - 已完成 → 清零（DELETE 记录），与勾选框的“取消”语义一致；
 * - 布尔型 → 1；
 * - 量化型（如 8 杯水）→ 当前值 +1，封顶 target；
 * - 没填 target 的量化型按 1 次算完成（与 shared isHabitDone 同口径）。
 */
export type HabitToggleLike = {
  isBoolean: boolean;
  targetValue: number | null;
  value: number;
  done: boolean;
};

export type HabitTogglePlan = {
  action: "log" | "clear";
  value: number;
  done: boolean;
};

export function nextHabitToggle(habit: HabitToggleLike): HabitTogglePlan {
  if (habit.done) return { action: "clear", value: 0, done: false };
  const current = Number.isFinite(habit.value) ? Math.max(0, habit.value) : 0;
  const target =
    habit.isBoolean ? 1 : habit.targetValue !== null && habit.targetValue > 0 ? habit.targetValue : null;
  const value = target !== null ? Math.min(target, current + 1) : current + 1;
  return { action: "log", value, done: value >= (target ?? 1) };
}

/** 把习惯一次性置为完成时写入的目标值（任务联动勾选时用，避免量化习惯只加 1） */
export function habitCompletionValue(habit: Pick<HabitToggleLike, "isBoolean" | "targetValue">): number {
  return habit.isBoolean ? 1 : Math.max(1, habit.targetValue ?? 1);
}

/**
 * 今日任务排序：未完成在前、已完成在后；同状态保持原有顺序（稳定）。
 * 为什么要排：首页「今天只做三件事」只取前 3 条，若不排序，先做完的 3 条会一直占位，
 * 真正待完成的 2 条反而被藏起来。
 */
export function orderTodayTasks<T extends { done: boolean }>(tasks: readonly T[]): T[] {
  const pending: T[] = [];
  const done: T[] = [];
  for (const task of tasks) {
    if (task.done) done.push(task);
    else pending.push(task);
  }
  return [...pending, ...done];
}
