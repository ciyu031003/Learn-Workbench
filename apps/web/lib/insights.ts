/**
 * Web 端“数据阅览”聚合层（仅服务端使用）。
 *
 * 这里不生成任何演示数据：所有数字来自用户自己的专注、任务、复习、408 刷卡、
 * 技能画像与在招岗位。移动端负责记录，Web 负责把记录翻译成诊断与下一步。
 */

import type { CareerReadiness, DashboardSummary, JobLearningPlan, MarketGapItem, UserSkillView } from "@learn-workbench/shared";
import { addDaysToDateKey, todayISOInZone } from "@learn-workbench/shared/domains";
import { pgPool } from "@/lib/db";
import { learningReviewQueue } from "@/lib/learning";
import { loadCardStats } from "@/lib/exam-408-cards";
import { aggregateMarketGaps, buildJobLearningPlan, listUserSkills } from "@/lib/skills";
import { computeRadar } from "@/lib/radar";
import {
  buildDiagnosis,
  buildNextActions,
  ensurePulseDays,
  rankGapSkills,
  summarizeFocus,
  summarizeSkills,
  type CareerJobLite,
  type Exam408Snapshot,
  type GrowthInsight,
  type MarketGapLite,
  type PulseDay,
  type WeakTopicLite,
} from "@/lib/insight-model";
import { formatSkillName, skillCategoryLabel } from "@/lib/skill-labels";

interface PulseRow {
  date: string;
  focus_minutes: number;
  tasks_total: number;
  tasks_done: number;
}

/** 近 N 天节奏：按东八区自然日聚合专注分钟与任务完成情况（含 0 值日期）。 */
export async function loadPulse(userId: string, days = 28, now = new Date()): Promise<PulseDay[]> {
  const today = todayISOInZone("Asia/Shanghai", now);
  const start = addDaysToDateKey(today, -(Math.max(1, days) - 1));
  const { rows } = await pgPool.query<PulseRow>(
    `SELECT to_char(d::date, 'YYYY-MM-DD') AS date,
            COALESCE(f.seconds, 0)::int AS focus_minutes,
            COALESCE(t.total, 0)::int AS tasks_total,
            COALESCE(t.done, 0)::int AS tasks_done
       FROM generate_series($2::date, $3::date, interval '1 day') AS d
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(duration_seconds), 0)::int AS seconds
           FROM focus_sessions
          WHERE user_id = $1 AND deleted_at IS NULL
            AND started_at >= (d::date AT TIME ZONE 'Asia/Shanghai')
            AND started_at < ((d::date + 1) AT TIME ZONE 'Asia/Shanghai')
       ) f ON TRUE
       LEFT JOIN LATERAL (
         SELECT count(*)::int AS total,
                count(*) FILTER (WHERE done)::int AS done
           FROM daily_tasks
          WHERE user_id = $1 AND task_date = d::date AND deleted_at IS NULL
       ) t ON TRUE
      ORDER BY d`,
    [userId, start, today]
  );
  return ensurePulseDays(
    rows.map((row) => ({
      date: row.date,
      focusMinutes: Math.max(0, Math.round(Number(row.focus_minutes) / 60)),
      tasksTotal: Math.max(0, Number(row.tasks_total) || 0),
      tasksDone: Math.max(0, Number(row.tasks_done) || 0),
    })),
    days
  );
}

function percent(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n <= 1 ? n * 100 : n);
}

async function loadExam408(userId: string): Promise<Exam408Snapshot | null> {
  try {
    const stats = await loadCardStats(userId);
    return {
      todayDone: stats.today.done,
      todayCorrect: stats.today.correct,
      accuracy: percent(stats.today.accuracy),
      dueCount: stats.totals.dueCount,
      newCount: stats.totals.newCount,
      masteredCount: stats.totals.masteredCount,
      totalCards: stats.totals.cards,
      streak: stats.streak,
      subjects: stats.subjects.map((subject) => ({
        title: subject.title,
        accuracy: percent(subject.accuracy),
        doneToday: subject.doneToday,
        dueCount: subject.dueCount,
        masteredCount: subject.masteredCount,
        cards: subject.cards,
      })),
    };
  } catch {
    return null;
  }
}

function toMarketGap(item: MarketGapItem): MarketGapLite {
  return {
    skill: item.skill,
    displayName: formatSkillName(item.skill),
    category: item.category,
    categoryLabel: skillCategoryLabel(item.category),
    jobCount: Number(item.jobCount) || 0,
    estimateHours: item.estimateHours ?? null,
    topicTitle: item.topicTitle ?? null,
  };
}

interface JobRow {
  jobId: number;
  title: string;
  company: string;
  city: string;
  overall: number;
  gapHours: number;
  matchedSkills: { skill: string; hit: boolean }[];
  missingSkills: { skill: string }[];
}

function toJob(row: JobRow): CareerJobLite {
  return {
    jobId: Number(row.jobId),
    title: row.title,
    company: row.company,
    city: row.city,
    overall: Math.round(Number(row.overall) || 0),
    gapHours: Number(row.gapHours) || 0,
    matchedSkills: (row.matchedSkills ?? []).filter((skill) => skill.hit).map((skill) => formatSkillName(skill.skill)),
    missingSkills: (row.missingSkills ?? []).map((skill) => formatSkillName(skill.skill)),
  };
}

export interface InsightOptions {
  /** 节奏天数（默认 28，仪表盘保留 14 天做近两周对比） */
  pulseDays?: number;
  /** 是否加载岗位计划（学习洞察页不需要） */
  withCareerPlan?: boolean;
  now?: Date;
}

async function loadExam408PointTitles(keys: string[]): Promise<Map<string, string>> {
  const internal = [...new Set(keys.map((key) => key.replace(/^yuanabd-408\//u, "beokayy-408/")))];
  if (internal.length === 0) return new Map();
  try {
    const { rows } = await pgPool.query<{ key: string; title: string }>(
      `SELECT key, title FROM exam_408_knowledge_points WHERE key = ANY($1::text[])`,
      [internal]
    );
    const byInternal = new Map(rows.map((row) => [row.key, row.title]));
    const out = new Map<string, string>();
    for (const key of keys) {
      const title = byInternal.get(key.replace(/^yuanabd-408\//u, "beokayy-408/"));
      if (title) out.set(key, title);
    }
    return out;
  } catch {
    return new Map();
  }
}

/** 学习洞察子集：节奏 + 复习 + 408，被仪表盘与 /insights/learning 共用。 */
export async function loadLearningInsights(userId: string, options: { pulseDays?: number; now?: Date } = {}) {
  const now = options.now ?? new Date();
  const [pulse, review, exam408] = await Promise.all([
    loadPulse(userId, options.pulseDays ?? 28, now).catch(() => [] as PulseDay[]),
    learningReviewQueue(userId, now, "all").catch(() => null),
    loadExam408(userId),
  ]);
  const focus = summarizeFocus(pulse);
  const rawWeakTopics = (review?.weakTopics ?? []).slice(0, 6);
  const pointTitles = await loadExam408PointTitles(
    rawWeakTopics.map((topic) => topic.topicKey).filter((key) => /-408\//u.test(key))
  );
  const weakTopics: WeakTopicLite[] = rawWeakTopics.map((topic) => ({
    // learning 域对 408 卡片的 stage/topic 没有内容索引，title 会回落成内部 key；
    // 用知识点表补一次展示名，避免把 beokayy-408/cn-01-01 直接上屏。
    title: pointTitles.get(topic.topicKey) ?? pointTitles.get(topic.topicKey.replace(/^yuanabd-408\//u, "beokayy-408/")) ?? topic.title,
    dueCount: topic.dueCount,
    wrongCount: topic.wrongCount,
  }));
  return {
    pulse,
    focus,
    dueReviews: review?.dueCount ?? 0,
    totalReviews: review?.totalCount ?? 0,
    masteredReviews: review?.masteredCount ?? 0,
    weakTopics,
    exam408,
  };
}

/** 仪表盘 / 成长驾驶舱聚合。 */
export async function getGrowthInsights(
  userId: string,
  readiness: CareerReadiness,
  summary: DashboardSummary,
  options: InsightOptions = {}
): Promise<GrowthInsight> {
  const now = options.now ?? new Date();
  const [learning, skillRows, market, radar] = await Promise.all([
    loadLearningInsights(userId, { pulseDays: options.pulseDays ?? 28, now }),
    listUserSkills(userId).catch(() => [] as UserSkillView[]),
    aggregateMarketGaps(userId, { limit: 6 }).catch(() => ({ gaps: [] as MarketGapItem[], totalJobs: 0 })),
    computeRadar(userId, { limit: 8 }).catch(() => null),
  ]);

  const skills = summarizeSkills(skillRows);
  const topJobs = (radar?.top ?? []).slice(0, 5).map((job) => toJob(job as unknown as JobRow));
  const targetRole = String(radar?.targetRole ?? "").trim() || readiness.targetRole || "目标岗位";

  let plan: JobLearningPlan | null = null;
  if ((options.withCareerPlan ?? true) && topJobs.length > 0) {
    plan = await buildJobLearningPlan(userId, topJobs[0].jobId).catch(() => null);
  }

  const rankedGaps = rankGapSkills(plan, 4);
  const topGap = rankedGaps[0] ?? null;
  const todayUndone = (summary.todayTasks ?? []).filter((task) => !task.done).length;
  const diagnosis = buildDiagnosis({
    readiness: { ...readiness, targetRole },
    focus: learning.focus,
    skillCount: skills.total,
    dueReviews: learning.dueReviews,
    topGapSkill: topGap ? formatSkillName(topGap.skill) : null,
    totalGapHours: plan?.totalHours ?? 0,
    gapCount: plan?.gaps.length ?? 0,
  });

  return {
    generatedAt: now.toISOString(),
    pulse: learning.pulse,
    focus: learning.focus,
    readiness,
    skills: {
      total: skills.total,
      strengths: skills.strengths,
      distribution: skills.distribution,
    },
    learning: {
      dueReviews: learning.dueReviews,
      totalReviews: learning.totalReviews,
      masteredReviews: learning.masteredReviews,
      weakTopics: learning.weakTopics,
      exam408: learning.exam408,
    },
    market: {
      totalJobs: Number(market.totalJobs) || 0,
      gaps: (market.gaps ?? []).map(toMarketGap),
    },
    career: {
      targetRole,
      matchedJobs: Number(radar?.counts.matched ?? readiness.matchedJobs ?? 0) || 0,
      topJobs,
      plan,
    },
    diagnosis,
    nextActions: buildNextActions({
      focus: learning.focus,
      dueReviews: learning.dueReviews,
      exam408Due: learning.exam408?.dueCount ?? 0,
      todayUndone,
      topGapSkill: topGap ? formatSkillName(topGap.skill) : null,
      topGapHours: topGap?.estimateHours ?? null,
      marketGapCount: market.gaps?.length ?? 0,
      hasPlan: Boolean(plan && plan.gaps.length > 0),
      skillCount: skills.total,
    }),
  };
}


