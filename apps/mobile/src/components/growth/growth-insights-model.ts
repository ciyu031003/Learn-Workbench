import { completionRatio, type GrowthMetricKey } from "./growth-model";
import { NO_RECORD } from "./growth-format";

/**
 * 数据看板（/growth-insights）的**纯派生层**：指标卡口径 + 下一步建议。
 *
 * 只做三件事，全部可单测、零 React / 零 react-native 运行期依赖：
 *  1) 把 hook 里的原始数字折成四张指标卡（习惯 / 饮水 / 运动 / 饮食），
 *     缺数据一律「—」并保持 ratio = null（没记录 ≠ 0）；
 *  2) 从指标里挑出「最该补」与「保持得最好」的两项；
 *  3) 结合本周记录天数 / 连续天数，给出最多 3 条可执行建议。
 *
 * 文案原则：不编造数据、不制造焦虑。所有百分比都由真实 ratio 计算，
 * 建议里永远带一条「下一步去哪」的入口。
 */

export interface GrowthMetricCard {
  key: GrowthMetricKey;
  label: string;
  /** 主值，形如 "2 / 4"；无数据时是「—」 */
  valueLabel: string;
  /** 主值单位（小字紧跟数字） */
  unit: string;
  /** 0..1；null = 今天这项没有数据 */
  ratio: number | null;
  /** 想补这项时的按钮文案 */
  actionLabel: string;
  /** 想补这项时去哪儿 */
  route: string;
}

export interface GrowthMetricSource {
  habitsDone: number | null;
  habitsScheduled: number | null;
  waterMl: number;
  waterTargetMl: number;
  waterRecorded: boolean;
  /** null = /api/daily 还没回来，不能当成 0 分钟 */
  exerciseMinutes: number | null;
  exerciseTargetMinutes: number;
  dietKcal: number | null;
  dietTargetKcal: number;
}

function clampRatio(value: number | null, target: number): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const safeTarget = Number.isFinite(target) && target > 0 ? target : null;
  return completionRatio(value, safeTarget);
}

function litres(ml: number): string {
  const safe = Number.isFinite(ml) && ml > 0 ? ml : 0;
  return (safe / 1000).toFixed(1);
}

/** 四张指标卡：顺序固定（习惯 → 饮水 → 运动 → 饮食），页面与建议共用同一口径 */
export function buildGrowthMetricCards(source: GrowthMetricSource): GrowthMetricCard[] {
  const habitsRatio = completionRatio(source.habitsDone, source.habitsScheduled);
  const waterRatio = source.waterRecorded ? clampRatio(source.waterMl, source.waterTargetMl) : null;
  const exerciseRatio = clampRatio(source.exerciseMinutes, source.exerciseTargetMinutes);
  const dietRatio = completionRatio(source.dietKcal, source.dietTargetKcal);

  return [
    {
      key: "habits",
      label: "习惯",
      valueLabel:
        source.habitsDone === null || source.habitsScheduled === null
          ? NO_RECORD
          : `${source.habitsDone} / ${source.habitsScheduled}`,
      unit: source.habitsDone === null || source.habitsScheduled === null ? "" : "项",
      ratio: habitsRatio,
      actionLabel: "去勾选",
      route: "/habits",
    },
    {
      key: "water",
      label: "饮水",
      valueLabel: `${litres(source.waterMl)} / ${litres(source.waterTargetMl)}`,
      unit: "L",
      ratio: waterRatio,
      actionLabel: "去补水",
      route: "/nutrition",
    },
    {
      key: "exercise",
      label: "运动",
      valueLabel:
        source.exerciseMinutes === null
          ? NO_RECORD
          : `${Math.max(0, Math.round(source.exerciseMinutes))} / ${Math.max(1, Math.round(source.exerciseTargetMinutes))}`,
      unit: source.exerciseMinutes === null ? "" : "min",
      ratio: exerciseRatio,
      actionLabel: "记训练",
      route: "/workout-add",
    },
    {
      key: "diet",
      label: "饮食",
      valueLabel:
        source.dietKcal === null
          ? NO_RECORD
          : `${Math.max(0, Math.round(source.dietKcal))} / ${Math.max(1, Math.round(source.dietTargetKcal))}`,
      unit: source.dietKcal === null ? "" : "kcal",
      ratio: dietRatio,
      actionLabel: "记一餐",
      route: "/nutrition-add",
    },
  ];
}

export type GrowthInsightTone = "focus" | "strength" | "rhythm";

export interface GrowthInsight {
  key: string;
  tone: GrowthInsightTone;
  title: string;
  body: string;
  actionLabel?: string;
  route?: string;
}

export interface GrowthInsightInput {
  metrics: readonly GrowthMetricCard[];
  recordedDays: number;
  streakDays: number;
  /** 统计窗口天数，默认 7 */
  windowDays?: number;
}

function percent(ratio: number): string {
  return `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`;
}

function safeCount(value: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(max, Math.round(value));
}

/** 最多返回 3 条：先「补短板」，再「保优势」，最后「续节奏」 */
export function buildGrowthInsights(input: GrowthInsightInput, limit = 3): GrowthInsight[] {
  const windowDays = Math.max(1, Math.round(Number.isFinite(input.windowDays ?? 7) ? (input.windowDays ?? 7) : 7));
  const known = input.metrics.filter(
    (metric): metric is GrowthMetricCard & { ratio: number } =>
      metric.ratio !== null && Number.isFinite(metric.ratio)
  );
  const recordedDays = safeCount(input.recordedDays, windowDays);
  const streakDays = safeCount(input.streakDays, Number.MAX_SAFE_INTEGER);

  if (known.length === 0) {
    const start: GrowthInsight = {
      key: "start",
      tone: "focus",
      title: "今天还没有记录",
      body: "先记一笔饮水或一餐，看板就会按你的真实数据给出判断。",
      actionLabel: "去记录",
      route: "/nutrition",
    };
    return [start].slice(0, Math.max(0, limit));
  }
  const out: GrowthInsight[] = [];
  let weakest = known[0];
  let strongest = known[0];
  for (const metric of known) {
    if (metric.ratio < weakest.ratio) weakest = metric;
    if (metric.ratio > strongest.ratio) strongest = metric;
  }

  if (weakest.ratio < 0.8) {
    out.push({
      key: `focus-${weakest.key}`,
      tone: "focus",
      title: `最值得补：${weakest.label}`,
      body: `今天${weakest.label}完成 ${percent(weakest.ratio)}，是四项里推进最慢的一项；补上这一笔，整体状态会明显回升。`,
      actionLabel: weakest.actionLabel,
      route: weakest.route,
    });
  }

  if (known.length > 1 && strongest.key !== weakest.key) {
    if (strongest.ratio >= 1) {
      out.push({
        key: `strength-${strongest.key}`,
        tone: "strength",
        title: `${strongest.label}已经达标`,
        body: `今天${strongest.label}已完成 ${strongest.valueLabel} ${strongest.unit}，保持住就是复利。`,
      });
    } else if (strongest.ratio >= 0.8) {
      out.push({
        key: `strength-${strongest.key}`,
        tone: "strength",
        title: `${strongest.label}保持得不错`,
        body: `今天${strongest.label}已完成 ${percent(strongest.ratio)}，再加一点就达标。`,
      });
    }
  }

  const remaining = Math.max(0, windowDays - recordedDays);
  const streakNote = streakDays >= 2 ? `，已经连续 ${streakDays} 天` : "";
  if (remaining === 0) {
    out.push({
      key: "rhythm-full",
      tone: "strength",
      title: "本周全勤",
      body: `近 ${windowDays} 天每天都有记录${streakNote}，节奏非常稳。`,
    });
  } else if (remaining === 1) {
    out.push({
      key: "rhythm-almost",
      tone: "rhythm",
      title: "本周只差一天",
      body: `已记录 ${recordedDays}/${windowDays} 天${streakNote}，明天补一笔就是全勤。`,
      actionLabel: "去记录",
      route: "/nutrition",
    });
  } else if (recordedDays >= Math.ceil(windowDays / 2)) {
    out.push({
      key: "rhythm-half",
      tone: "rhythm",
      title: "本周已经过半",
      body: `已记录 ${recordedDays}/${windowDays} 天${streakNote}，再补 ${Math.min(2, remaining)} 天就能把节奏拉满。`,
      actionLabel: "去记录",
      route: "/nutrition",
    });
  } else {
    out.push({
      key: "rhythm-slow",
      tone: "rhythm",
      title: "本周节奏偏慢",
      body: `近 ${windowDays} 天只记录了 ${recordedDays} 天${streakNote}，今天补一笔就能续上。`,
      actionLabel: "去记录",
      route: "/nutrition",
    });
  }

  return out.slice(0, Math.max(0, limit));
}
