import type { CareerReadiness, JobLearningPlan, SkillGapItem } from "@learn-workbench/shared";
import { formatSkillName, skillCategoryLabel } from "@/lib/skill-labels";

/** 一天的节奏数据（东八区自然日口径，服务端已按日聚合）。 */
export interface PulseDay {
  date: string;
  focusMinutes: number;
  tasksTotal: number;
  tasksDone: number;
}

export interface FocusSummary {
  weekMinutes: number;
  previousWeekMinutes: number;
  /** 与上周相比的百分比；上周为 0 时为 null（不伪造 0% 或 100%）。 */
  deltaPercent: number | null;
  activeDays: number;
  todayMinutes: number;
  bestDay: PulseDay | null;
  weekTasksTotal: number;
  weekTasksDone: number;
}

export interface CareerJobLite {
  jobId: number;
  title: string;
  company: string;
  city: string;
  overall: number;
  gapHours: number;
  matchedSkills: string[];
  missingSkills: string[];
}

export interface SkillLite {
  id: number;
  name: string;
  displayName: string;
  category: string;
  categoryLabel: string;
  level: number;
}

export interface WeakTopicLite {
  title: string;
  dueCount: number;
  wrongCount: number;
}

export interface Exam408SubjectLite {
  title: string;
  accuracy: number | null;
  doneToday: number;
  dueCount: number;
  masteredCount: number;
  cards: number;
}

export interface Exam408Snapshot {
  todayDone: number;
  todayCorrect: number;
  accuracy: number | null;
  dueCount: number;
  newCount: number;
  masteredCount: number;
  totalCards: number;
  streak: number;
  subjects: Exam408SubjectLite[];
}

export interface MarketGapLite {
  skill: string;
  displayName: string;
  category: string;
  categoryLabel: string;
  jobCount: number;
  estimateHours: number | null;
  topicTitle: string | null;
}

export interface Diagnosis {
  code: "empty-profile" | "no-study" | "review" | "gap" | "steady";
  headline: string;
  detail: string;
  tone: "neutral" | "focus" | "career" | "review";
}

export interface InsightAction {
  key: string;
  title: string;
  detail: string;
  href: string;
  cta: string;
  tone: "study" | "career" | "review" | "health";
}

export interface GrowthInsight {
  generatedAt: string;
  pulse: PulseDay[];
  focus: FocusSummary;
  readiness: CareerReadiness;
  skills: {
    total: number;
    strengths: SkillLite[];
    distribution: { level: number; count: number }[];
  };
  learning: {
    dueReviews: number;
    totalReviews: number;
    masteredReviews: number;
    weakTopics: WeakTopicLite[];
    exam408: Exam408Snapshot | null;
  };
  market: {
    totalJobs: number;
    gaps: MarketGapLite[];
  };
  career: {
    /** 求职目标（user_settings.target_role 优先），与学习路线名分开。 */
    targetRole: string;
    matchedJobs: number;
    topJobs: CareerJobLite[];
    plan: JobLearningPlan | null;
  };
  diagnosis: Diagnosis;
  nextActions: InsightAction[];
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** 近 7 天 / 前 7 天聚合；输入按日期升序，允许不足 14 天。 */
export function summarizeFocus(pulse: readonly PulseDay[]): FocusSummary {
  const days = pulse.filter((day) => Boolean(day.date)).slice(-14);
  const current = days.slice(-7);
  const previous = days.slice(0, Math.max(0, days.length - 7));
  const sum = (rows: readonly PulseDay[], pick: (row: PulseDay) => number) =>
    rows.reduce((total, row) => total + Math.max(0, Number(pick(row)) || 0), 0);

  const weekMinutes = sum(current, (day) => day.focusMinutes);
  const previousWeekMinutes = sum(previous, (day) => day.focusMinutes);
  const bestDay = current.reduce<PulseDay | null>((best, day) => {
    if (!best) return day.focusMinutes > 0 ? day : null;
    return day.focusMinutes > best.focusMinutes ? day : best;
  }, null);

  return {
    weekMinutes,
    previousWeekMinutes,
    deltaPercent:
      previousWeekMinutes > 0
        ? Math.round(((weekMinutes - previousWeekMinutes) / previousWeekMinutes) * 100)
        : null,
    activeDays: current.filter((day) => day.focusMinutes > 0).length,
    todayMinutes: days.length > 0 ? Math.max(0, Number(days[days.length - 1]?.focusMinutes) || 0) : 0,
    bestDay,
    weekTasksTotal: sum(current, (day) => day.tasksTotal),
    weekTasksDone: sum(current, (day) => day.tasksDone),
  };
}

/** 连续专注天数：从今天往回数；今天还没开始时不提前断签（从昨天算起）。 */
export function computeFocusStreak(days: readonly PulseDay[]): number {
  const sorted = [...days].filter((day) => Boolean(day.date)).sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 0) return 0;
  let index = sorted.length - 1;
  if ((sorted[index]?.focusMinutes ?? 0) <= 0) index -= 1;
  let streak = 0;
  while (index >= 0 && (sorted[index]?.focusMinutes ?? 0) > 0) {
    streak += 1;
    index -= 1;
  }
  return streak;
}

export function taskCompletionPercent(focus: Pick<FocusSummary, "weekTasksTotal" | "weekTasksDone">): number | null {
  if (focus.weekTasksTotal <= 0) return null;
  return clamp(Math.round((focus.weekTasksDone / focus.weekTasksTotal) * 100), 0, 100);
}

export function formatHours(hours: number | null | undefined): string {
  const value = Number(hours);
  if (!Number.isFinite(value) || value <= 0) return "时长待估";
  if (value < 1) return `${Math.round(value * 60)} 分钟`;
  return `${Math.round(value * 10) / 10} 小时`;
}

export function formatWeeks(weeks: number | null | undefined): string {
  const value = Number(weeks);
  if (!Number.isFinite(value) || value <= 0) return "待评估";
  return `约 ${Math.round(value)} 周`;
}

export function rankGapSkills(plan: JobLearningPlan | null, limit = 4): SkillGapItem[] {
  if (!plan) return [];
  const ordered = plan.phases.flatMap((phase) => phase.skills);
  const source = ordered.length > 0 ? ordered : plan.gaps;
  const seen = new Set<string>();
  const ranked: SkillGapItem[] = [];
  for (const gap of source) {
    const key = gap.skill.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    ranked.push(gap);
    if (ranked.length >= limit) break;
  }
  return ranked;
}

/** 技能画像 → 优势（Lv3+）与等级分布。强度排序按等级降序、名称升序。 */
export function summarizeSkills(skills: readonly { id: number; name: string; category: string; level: number }[]) {
  const normalized: SkillLite[] = skills.map((skill) => ({
    id: Number(skill.id),
    name: skill.name,
    displayName: formatSkillName(skill.name),
    category: skill.category,
    categoryLabel: skillCategoryLabel(skill.category),
    level: clamp(Math.round(Number(skill.level) || 0), 0, 5),
  }));
  const strengths = normalized
    .filter((skill) => skill.level >= 3)
    .sort((a, b) => b.level - a.level || a.displayName.localeCompare(b.displayName, "zh"));
  const distribution = Array.from({ length: 6 }, (_, level) => ({
    level,
    count: normalized.filter((skill) => skill.level === level).length,
  }));
  return { total: normalized.length, strengths, distribution, normalized };
}

export function buildDiagnosis(input: {
  readiness: CareerReadiness;
  focus: FocusSummary;
  skillCount: number;
  dueReviews: number;
  topGapSkill: string | null;
  totalGapHours: number;
  gapCount: number;
}): Diagnosis {
  const { readiness, focus, skillCount, dueReviews, topGapSkill, totalGapHours, gapCount } = input;
  const target = readiness.targetRole || "目标岗位";

  if (skillCount <= 0) {
    return {
      code: "empty-profile",
      headline: "先建立你的能力基线",
      detail: "技能画像还是空的。补齐 3–5 项真实技能后，岗位差距、学习路径和每日建议才会开始准确。",
      tone: "neutral",
    };
  }
  if (focus.weekMinutes <= 0) {
    return {
      code: "no-study",
      headline: "这周还没有留下学习记录",
      detail: "不需要一上来就拼时长。先完成一个 25 分钟专注，让系统重新拿到你的节奏数据。",
      tone: "focus",
    };
  }
  if (dueReviews >= 8) {
    return {
      code: "review",
      headline: "复习队列正在决定你的上限",
      detail: `有 ${dueReviews} 个知识点到期。先清掉记忆债，再学新内容，单位时间的收益最高。`,
      tone: "review",
    };
  }
  if (gapCount > 0 && readiness.overall < 55) {
    return {
      code: "gap",
      headline: `距离「${target}」还差 ${gapCount} 项能力`,
      detail: `按当前岗位计划，补齐核心缺口约需 ${formatHours(totalGapHours)}。建议从「${topGapSkill ?? "第一项缺口"}」开始，先拿下一个可验证的成果。`,
      tone: "career",
    };
  }
  return {
    code: "steady",
    headline: "节奏已经建立，接下来拼的是复利",
    detail: `本周已投入 ${formatHours(focus.weekMinutes)}，覆盖 ${focus.activeDays} 天。保持当前节奏，把最有价值的缺口逐个变成作品和面试素材。`,
    tone: "career",
  };
}

export function buildNextActions(input: {
  focus: FocusSummary;
  dueReviews: number;
  exam408Due: number;
  todayUndone: number;
  topGapSkill: string | null;
  topGapHours: number | null;
  marketGapCount: number;
  hasPlan: boolean;
  skillCount: number;
}): InsightAction[] {
  const actions: InsightAction[] = [];

  if (input.skillCount <= 0) {
    actions.push({
      key: "profile",
      title: "补齐技能画像",
      detail: "从简历资产回填，或手动确认你真正掌握的技能等级。",
      href: "/career/skills",
      cta: "去完善",
      tone: "career",
    });
  }
  if (input.dueReviews > 0) {
    actions.push({
      key: "review",
      title: `清掉 ${input.dueReviews} 个到期复习`,
      detail: "先复习再学新内容，避免“学过但记不住”的虚假进度。",
      href: "/insights/learning",
      cta: "看复习负荷",
      tone: "review",
    });
  }
  if (input.todayUndone > 0) {
    actions.push({
      key: "today",
      title: `完成今天剩下的 ${input.todayUndone} 个任务`,
      detail: "今日任务是学习计划与岗位缺口的执行入口。",
      href: "/tasks",
      cta: "继续执行",
      tone: "study",
    });
  }
  if (input.hasPlan && input.topGapSkill) {
    actions.push({
      key: "gap",
      title: `补强「${input.topGapSkill}」`,
      detail: `这是当前岗位计划里最靠前的缺口，预计 ${formatHours(input.topGapHours)}。`,
      href: "/career",
      cta: "查看路径",
      tone: "career",
    });
  }
  if (input.exam408Due > 0) {
    actions.push({
      key: "408",
      title: `刷掉 ${input.exam408Due} 张到期 408 速记卡`,
      detail: "用 10 分钟做一次主动回忆，比重读讲义更有效。",
      href: "/learn/408",
      cta: "去冲刺",
      tone: "study",
    });
  }
  if (input.marketGapCount > 0) {
    actions.push({
      key: "market",
      title: "对照市场高频技能补短板",
      detail: `市场上有 ${input.marketGapCount} 项高频技能还没有达到你的目标等级。`,
      href: "/career/skills",
      cta: "看缺口",
      tone: "career",
    });
  }
  if (actions.length === 0) {
    actions.push({
      key: "insight",
      title: "回顾这段时间的学习数据",
      detail: "当前没有紧急缺口。用洞察页确认下一阶段的投入方向。",
      href: "/insights/learning",
      cta: "看洞察",
      tone: "study",
    });
  }
  return actions.slice(0, 4);
}

/** 14 → 28 天补齐：服务端 SQL 已补零，这里只做展示层缺失日期防御。 */
export function ensurePulseDays(pulse: readonly PulseDay[], expected = 28): PulseDay[] {
  if (pulse.length === 0) return [];
  const byDate = new Map(pulse.map((day) => [day.date, day]));
  const sorted = [...pulse].sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted[sorted.length - 1];
  const [year, month, day] = last.date.split("-").map(Number);
  if (!year || !month || !day) return sorted;
  const end = Date.UTC(year, month - 1, day);
  const out: PulseDay[] = [];
  for (let offset = expected - 1; offset >= 0; offset -= 1) {
    const d = new Date(end - offset * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    out.push(byDate.get(key) ?? { date: key, focusMinutes: 0, tasksTotal: 0, tasksDone: 0 });
  }
  return out;
}

export interface LearningAdvice {
  key: string;
  title: string;
  detail: string;
  tone: "review" | "study" | "career" | "steady";
}

/** 学习洞察页的三条“可执行结论”，按紧急度排序。 */
export function buildLearningAdvice(input: {
  dueReviews: number;
  examAccuracy: number | null;
  activeDays: number;
  mastery: number;
  totalReviews: number;
  /** 可选：用于在数据不够极端时补足可执行建议，缺失时不影响既有结论。 */
  todayMinutes?: number;
  weekTasksTotal?: number;
  weekTasksDone?: number;
}): LearningAdvice[] {
  const advice: LearningAdvice[] = [];
  if (input.dueReviews > 0) {
    advice.push({
      key: "review",
      title: `先清掉 ${input.dueReviews} 个到期复习`,
      detail: "到期未复习会拉低掌握度的时间新鲜度。用一次主动回忆，把“学过”变成“记得住”。",
      tone: "review",
    });
  }
  if (input.examAccuracy !== null && input.examAccuracy < 60) {
    advice.push({
      key: "accuracy",
      title: "408 正确率还没过 60%",
      detail: "先复盘错题涉及的知识点，再继续刷新卡。正确率比刷卡数量更能代表真实水平。",
      tone: "study",
    });
  }
  if (input.activeDays <= 2) {
    advice.push({
      key: "rhythm",
      title: "学习节奏还没有形成",
      detail: "连续 3 天每天 25 分钟，比周末一次性学 4 小时更容易形成长期记忆。",
      tone: "study",
    });
  } else if (input.activeDays >= 5) {
    advice.push({
      key: "steady",
      title: "这周节奏很稳，保持住",
      detail: `已连续覆盖 ${input.activeDays} 天。下一步把学习内容与目标岗位缺口对齐，避免“学了很多但用不上”。`,
      tone: "steady",
    });
  }
  if (input.mastery < 40 && input.totalReviews > 0) {
    advice.push({
      key: "mastery",
      title: "掌握度偏低，别急着开新内容",
      detail: "当前掌握度更像“见过”而不是“会用”。优先复习与做题，把已学内容压实。",
      tone: "review",
    });
  }
  if (advice.length === 0) {
    advice.push({
      key: "keep",
      title: "当前学习系统运转正常",
      detail: "没有到期积压，正确率与节奏都在健康区间。可以把时间投到岗位缺口对应的新模块。",
      tone: "steady",
    });
  }
  if (advice.length < 3 && Number(input.weekTasksTotal ?? 0) > 0) {
    const total = Math.max(0, Number(input.weekTasksTotal) || 0);
    const done = Math.max(0, Number(input.weekTasksDone) || 0);
    if (done / total < 0.5) {
      advice.push({
        key: "tasks",
        title: `本周任务完成 ${done}/${total}`,
        detail: "任务堆积会稀释专注。先完成一项 25 分钟的任务，再打开新的内容。",
        tone: "study",
      });
    }
  }
  if (advice.length < 3 && (input.todayMinutes ?? 0) === 0 && input.activeDays > 0) {
    advice.push({
      key: "today",
      title: "今天还没有专注记录",
      detail: "用 25 分钟把节奏接上；连续性比单次时长更能决定长期记忆。",
      tone: "steady",
    });
  }
  if (advice.length < 3 && input.totalReviews > 0) {
    advice.push({
      key: "review-habit",
      title: "学完新内容后立刻做一次回顾",
      detail: "把当天学到的 3 个要点写成自测卡，隔天再回忆一次，比重复阅读更有效。",
      tone: "study",
    });
  }
  return advice.slice(0, 3);
}

/** 时长展示：0 是“真的 0”，不是“待估”。用于专注/学习投入。 */
export function formatDuration(minutes: number | null | undefined): string {
  const value = Math.max(0, Math.round(Number(minutes) || 0));
  if (value === 0) return "0 分钟";
  if (value < 60) return `${value} 分钟`;
  const hours = value / 60;
  return `${Math.round(hours * 10) / 10} 小时`;
}
