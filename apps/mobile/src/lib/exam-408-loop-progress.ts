import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * 408 学习闭环 · 今日四步进度（v2.9.4）。
 *
 * 为什么需要：学习法页此前的四步是「静态说明」，用户看完仍不知道自己今天走到哪。
 * 这一层把「预习 → 基础练 → 错因复盘 → 间隔复习」变成可勾选、可自动判定的今日清单：
 * - 能由真实数据判定的步骤（刷卡目标完成、到期卡清零）自动置为完成；
 * - 无法自动判定的步骤（精读、错因复盘）由用户手动确认，绝不伪造完成状态。
 *
 * 存储只在本机（AsyncStorage），按自然日隔离：换一天自动从 0 开始。
 */

export const EXAM408_LOOP_STEP_KEYS = ["preview", "practice", "review", "recall"] as const;
export type Exam408LoopStepKey = (typeof EXAM408_LOOP_STEP_KEYS)[number];

export interface Exam408LoopProgress {
  /** 业务日（东八区）：2026-12-03 */
  date: string;
  done: Partial<Record<Exam408LoopStepKey, boolean>>;
  updatedAt: string;
}

/** 本机键：`{ date, done, updatedAt }` */
export const LOOP_PROGRESS_STORAGE_KEY = "lwb.exam408.loop.progress.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isLoopStepKey(value: unknown): value is Exam408LoopStepKey {
  return typeof value === "string" && (EXAM408_LOOP_STEP_KEYS as readonly string[]).includes(value);
}

/** 空进度：某天还没打过任何勾 */
export function emptyLoopProgress(date: string, updatedAt = new Date().toISOString()): Exam408LoopProgress {
  return { date: typeof date === "string" ? date : "", done: {}, updatedAt };
}

/** 脏数据一律收敛成 null（调用方回落到空进度），永不抛异常 */
export function normalizeLoopProgress(value: unknown): Exam408LoopProgress | null {
  if (!isRecord(value)) return null;
  const date = typeof value.date === "string" ? value.date.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const done: Partial<Record<Exam408LoopStepKey, boolean>> = {};
  const rawDone = isRecord(value.done) ? value.done : {};
  for (const key of EXAM408_LOOP_STEP_KEYS) {
    if (rawDone[key] === true) done[key] = true;
  }
  const updatedAt = typeof value.updatedAt === "string" && value.updatedAt ? value.updatedAt : new Date(0).toISOString();
  return { date, done, updatedAt };
}

/** 勾选 / 取消某一步（返回新对象，不改入参） */
export function toggleLoopStep(
  progress: Exam408LoopProgress,
  step: Exam408LoopStepKey,
  now = new Date().toISOString(),
): Exam408LoopProgress {
  const done = { ...progress.done };
  if (done[step]) delete done[step];
  else done[step] = true;
  return { ...progress, done, updatedAt: now };
}

/**
 * 能从真实数据判定的步骤：
 * - practice：今日刷卡已达到每日目标；
 * - recall：今日已经开始且到期卡清零。
 * 其余步骤必须由用户手动确认（精读是否读懂、错因是否写完，系统无法可靠判断）。
 */
export function autoLoopDone(
  board: { today?: { done?: number } | null; totals?: { dueCount?: number } | null } | null,
  dailyGoal: number,
): Partial<Record<Exam408LoopStepKey, boolean>> {
  const done = Math.max(0, Number(board?.today?.done ?? 0) || 0);
  const due = Math.max(0, Number(board?.totals?.dueCount ?? 0) || 0);
  const goal = Math.max(1, Math.floor(Number(dailyGoal) || 1));
  const auto: Partial<Record<Exam408LoopStepKey, boolean>> = {};
  if (done >= goal) auto.practice = true;
  if (done > 0 && due === 0) auto.recall = true;
  return auto;
}

/** 手动勾选 ∪ 自动判定 */
export function mergeLoopDone(
  progress: Exam408LoopProgress,
  auto: Partial<Record<Exam408LoopStepKey, boolean>>,
): Record<Exam408LoopStepKey, boolean> {
  const merged = {} as Record<Exam408LoopStepKey, boolean>;
  for (const key of EXAM408_LOOP_STEP_KEYS) {
    merged[key] = Boolean(progress.done[key] || auto[key]);
  }
  return merged;
}

export function loopDoneCount(done: Record<Exam408LoopStepKey, boolean>): number {
  return EXAM408_LOOP_STEP_KEYS.reduce((sum, key) => sum + (done[key] ? 1 : 0), 0);
}

/** 第一个未完成的步骤（全部完成返回 null） */
export function nextLoopStep(done: Record<Exam408LoopStepKey, boolean>): Exam408LoopStepKey | null {
  for (const key of EXAM408_LOOP_STEP_KEYS) {
    if (!done[key]) return key;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 本机读写（全部吞异常：进度丢一次也不能让页面崩）                        */
/* ------------------------------------------------------------------ */

export async function loadLoopProgress(date: string): Promise<Exam408LoopProgress> {
  try {
    const raw = await AsyncStorage.getItem(LOOP_PROGRESS_STORAGE_KEY);
    if (!raw) return emptyLoopProgress(date);
    const parsed = normalizeLoopProgress(JSON.parse(raw));
    if (!parsed) return emptyLoopProgress(date);
    // 跨天自动重置：昨天的勾不带到今天
    return parsed.date === date ? parsed : emptyLoopProgress(date);
  } catch {
    return emptyLoopProgress(date);
  }
}

export async function saveLoopProgress(progress: Exam408LoopProgress): Promise<void> {
  try {
    await AsyncStorage.setItem(LOOP_PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // 本地存储失败不影响本次会话内的展示
  }
}
