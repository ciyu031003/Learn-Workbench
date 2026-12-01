/**
 * 今日动量的纯决策层（不引用 React / router / store）。
 *
 * 把「今天最该做什么」从 use-learn-screen 的 useMemo 里抽出来，便于单测锁定优先级：
 * 到期复习 → 今日未完成任务 → 上次阅读 → 408 速刷。
 */

export type MomentumAction = "review" | "tasks" | "resume" | "exam408";

export interface MomentumRecommendation {
  action: MomentumAction;
  kicker: string;
  title: string;
  meta: string;
  cta: string;
}

export interface MomentumInput {
  goalReached: boolean;
  streak: number;
  reviewDue: number;
  reviewReady: boolean;
  openTaskCount: number;
  doneTaskCount: number;
  totalTaskCount: number;
  nextTaskTitle: string | null;
  resume: { title: string; meta: string; cta: string } | null;
}

export interface LearnMomentumModel extends MomentumRecommendation {
  goalMinutes: number;
  todayMinutes: number;
  goalPercent: number;
  goalReached: boolean;
  streak: number;
  ctaA11y: string;
  onCta: () => void;
  secondary: { key: "tasks" | "review" | "exam408"; label: string; a11y: string; onPress: () => void }[];
}

export function resolveMomentumRecommendation({
  goalReached,
  streak,
  reviewDue,
  reviewReady,
  openTaskCount,
  doneTaskCount,
  totalTaskCount,
  nextTaskTitle,
  resume,
}: MomentumInput): MomentumRecommendation {
  let recommendation: MomentumRecommendation = {
    action: "exam408",
    kicker: "今天从一小步开始",
    title: "408 速刷 10 题",
    meta: "先做 10 题，找到今天的学习状态",
    cta: "去 408 专区",
  };

  if (reviewReady && reviewDue > 0) {
    recommendation = {
      action: "review",
      kicker: "今日热身",
      title: "先清 " + reviewDue + " 个到期复习",
      meta: "5 分钟唤醒记忆，再进入新内容",
      cta: "开始复习",
    };
  } else if (nextTaskTitle && openTaskCount > 0) {
    recommendation = {
      action: "tasks",
      kicker: "今日计划",
      title: nextTaskTitle,
      meta:
        "今日 " + doneTaskCount + "/" + totalTaskCount + " 已完成" +
        (openTaskCount > 0 ? " · 还剩 " + openTaskCount + " 项" : ""),
      cta: "接着完成",
    };
  } else if (resume) {
    recommendation = {
      action: "resume",
      kicker: "继续上次",
      title: resume.title,
      meta: resume.meta,
      cta: resume.cta,
    };
  }

  if (goalReached) {
    recommendation = {
      ...recommendation,
      kicker: "今日目标已达成",
      meta: (streak > 0 ? "连续 " + streak + " 天 · " : "") + "想加练一组也随时可以",
    };
  } else if (streak > 0) {
    recommendation = { ...recommendation, meta: recommendation.meta + " · 连续 " + streak + " 天" };
  }

  return recommendation;
}
