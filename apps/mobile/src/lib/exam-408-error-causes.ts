import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * 408 错因结构化记录（v2.9.4）。
 *
 * 刷卡评「忘记 / 模糊」后，让用户一次点选四类错因之一：
 * 概念不清 / 记忆模糊 / 计算失误 / 审题偏差。
 *
 * 为什么只做四类：错因分类越细，用户越不愿意记；四类足够区分「没懂 / 没记住 /
 * 算错 / 看错」，并直接对应四种补强动作（回精读 / 隔天回忆 / 限时重算 / 圈关键词）。
 *
 * 数据只存本机，按业务日聚合；同一张卡同一天重复记录时保留最后一次。
 */

export const EXAM408_ERROR_CAUSES = [
  { key: "concept", label: "概念不清", hint: "回精读补定义、边界和反例" },
  { key: "memory", label: "记忆模糊", hint: "隔天再回忆，不要连续硬背" },
  { key: "calc", label: "计算失误", hint: "限时重算一次，把步骤写全" },
  { key: "read", label: "审题偏差", hint: "圈出限制词、单位与问法" },
] as const;

export type Exam408ErrorCause = (typeof EXAM408_ERROR_CAUSES)[number]["key"];

export interface Exam408ErrorCauseRecord {
  cardKey: string;
  cause: Exam408ErrorCause;
  /** 业务日（东八区） */
  day: string;
  subjectKey?: string;
  at: string;
}

export interface Exam408ErrorCauseCount {
  key: Exam408ErrorCause;
  label: string;
  hint: string;
  count: number;
}

/** 本机键：记录数组，按时间倒序，最多 400 条 */
export const ERROR_CAUSE_STORAGE_KEY = "lwb.exam408.error-causes.v1";
export const ERROR_CAUSE_LIMIT = 400;

const CAUSE_KEYS = EXAM408_ERROR_CAUSES.map((item) => item.key) as readonly Exam408ErrorCause[];

export function isExam408ErrorCause(value: unknown): value is Exam408ErrorCause {
  return typeof value === "string" && (CAUSE_KEYS as readonly string[]).includes(value);
}

export function errorCauseMeta(cause: Exam408ErrorCause): { label: string; hint: string } {
  const row = EXAM408_ERROR_CAUSES.find((item) => item.key === cause);
  return row ? { label: row.label, hint: row.hint } : { label: "错因", hint: "" };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 脏数据逐条丢弃，永不抛异常 */
export function normalizeErrorCauseRecords(value: unknown): Exam408ErrorCauseRecord[] {
  if (!Array.isArray(value)) return [];
  const out: Exam408ErrorCauseRecord[] = [];
  for (const row of value) {
    if (!isRecord(row)) continue;
    const cardKey = typeof row.cardKey === "string" ? row.cardKey.trim() : "";
    const day = typeof row.day === "string" ? row.day.trim() : "";
    const at = typeof row.at === "string" ? row.at : "";
    if (!cardKey || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !at) continue;
    if (!isExam408ErrorCause(row.cause)) continue;
    const subjectKey = typeof row.subjectKey === "string" && row.subjectKey.trim() ? row.subjectKey.trim() : undefined;
    out.push({ cardKey, cause: row.cause, day, subjectKey, at });
    if (out.length >= ERROR_CAUSE_LIMIT) break;
  }
  return out;
}

/** 追加一条：同一张卡同一天只保留最后一次，超出上限截断 */
export function appendErrorCauseRecord(
  records: readonly Exam408ErrorCauseRecord[],
  record: Exam408ErrorCauseRecord,
): Exam408ErrorCauseRecord[] {
  const rest = records.filter((item) => !(item.cardKey === record.cardKey && item.day === record.day));
  return [record, ...rest].slice(0, ERROR_CAUSE_LIMIT);
}

/** 当日错因分布（固定四类顺序，包含 0 次） */
export function summarizeErrorCauses(
  records: readonly Exam408ErrorCauseRecord[],
  day: string,
): Exam408ErrorCauseCount[] {
  const counts = new Map<Exam408ErrorCause, number>();
  for (const record of records) {
    if (record.day !== day) continue;
    counts.set(record.cause, (counts.get(record.cause) ?? 0) + 1);
  }
  return EXAM408_ERROR_CAUSES.map((item) => ({
    key: item.key,
    label: item.label,
    hint: item.hint,
    count: counts.get(item.key) ?? 0,
  }));
}

/** 当日记录总数（用于「已记录 N 道错因」） */
export function errorCauseTotal(records: readonly Exam408ErrorCauseRecord[], day: string): number {
  return records.reduce((sum, record) => sum + (record.day === day ? 1 : 0), 0);
}

/** 当日占比最高的错因；没有记录返回 null */
export function dominantErrorCause(
  records: readonly Exam408ErrorCauseRecord[],
  day: string,
): Exam408ErrorCauseCount | null {
  const rows = summarizeErrorCauses(records, day);
  const top = rows.reduce<Exam408ErrorCauseCount | null>(
    (best, row) => (row.count > 0 && (!best || row.count > best.count) ? row : best),
    null,
  );
  return top;
}

/* ------------------------------------------------------------------ */
/* 本机读写                                                             */
/* ------------------------------------------------------------------ */

export async function loadErrorCauseRecords(): Promise<Exam408ErrorCauseRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(ERROR_CAUSE_STORAGE_KEY);
    if (!raw) return [];
    return normalizeErrorCauseRecords(JSON.parse(raw));
  } catch {
    return [];
  }
}

async function saveErrorCauseRecords(records: Exam408ErrorCauseRecord[]): Promise<void> {
  try {
    await AsyncStorage.setItem(ERROR_CAUSE_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // 记录失败不阻断刷卡主流程
  }
}

/** 记录一次错因；返回写入后的完整记录（供页面即时刷新统计） */
export async function recordErrorCause(input: {
  cardKey: string;
  cause: Exam408ErrorCause;
  day: string;
  subjectKey?: string;
  now?: Date;
}): Promise<Exam408ErrorCauseRecord[]> {
  const cardKey = typeof input.cardKey === "string" ? input.cardKey.trim() : "";
  if (!cardKey || !isExam408ErrorCause(input.cause)) return loadErrorCauseRecords();
  const at = (input.now ?? new Date()).toISOString();
  const record: Exam408ErrorCauseRecord = {
    cardKey,
    cause: input.cause,
    day: input.day,
    at,
    ...(input.subjectKey ? { subjectKey: input.subjectKey } : {}),
  };
  const current = await loadErrorCauseRecords();
  const next = appendErrorCauseRecord(current, record);
  await saveErrorCauseRecords(next);
  return next;
}
