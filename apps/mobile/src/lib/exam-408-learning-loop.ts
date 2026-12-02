import type { Exam408CardStatsBoard } from "@/lib/exam-408-cards";
import type { PaperAttemptRecord } from "@/lib/paper-history";

/**
 * 408 学习闭环 · 纯规划层（v2.9.3）。
 *
 * 这一层只回答两个问题：
 * 1) 根据用户今天真实的刷卡 / 正确率 / 套卷记录，下一步最该做什么？
 * 2) 四科里哪一科最需要优先补强？
 *
 * 依赖纪律：只做 type import。exam-408-cards 与 paper-history 都带 AsyncStorage /
 * 网络副作用，不能在 node 单测里被值注入。所有输入都做脏数据收敛，永不抛异常。
 */

/** 与 exam-408-cards 的每日 10 张目标保持一致（纯函数层不引用带存储副作用的模块）。 */
export const EXAM408_LOOP_DAILY_CARDS = 10;
/** 7 天没有完整套卷，就建议补一套限时真题。 */
export const EXAM408_LOOP_PAPER_GAP_DAYS = 7;

export type Exam408LoopTarget = "study" | "drill" | "mistake" | "papers" | "history";
export type Exam408LoopKey = "preview" | "practice" | "review" | "recall" | "paper";

export interface Exam408LoopSubjectInsight {
  key: string;
  title: string;
  cards: number;
  due: number;
  mastered: number;
  /** 0-100；服务端没有正确率时为 null */
  accuracy: number | null;
  /** 内部排序用风险分，不直接展示 */
  risk: number;
}

export interface Exam408LoopNext {
  key: Exam408LoopKey;
  title: string;
  reason: string;
  cta: string;
  target: Exam408LoopTarget;
}

export interface Exam408LoopSnapshot {
  due: number;
  newCount: number;
  todayDone: number;
  todayGoal: number;
  /** 0-100；今日还没刷卡时为 null */
  accuracy: number | null;
  judgedToday: number;
  paperCount: number;
  /** 距最近一次套卷的整天数；没有记录为 null */
  daysSincePaper: number | null;
  weakestSubject: Exam408LoopSubjectInsight | null;
  next: Exam408LoopNext;
}

function count(value: unknown): number {
  const parsed =
    typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.floor(parsed);
}

/** 服务端比率是 0..1；兼容历史数据里的 0..100。 */
function percent(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return null;
  const pct = parsed <= 1 ? parsed * 100 : parsed;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

function latestPaperMs(attempts: readonly PaperAttemptRecord[]): number | null {
  let latest: number | null = null;
  for (const attempt of attempts) {
    const raw = attempt?.submittedAt ?? attempt?.createdAt ?? "";
    const ms = typeof raw === "string" ? Date.parse(raw) : Number.NaN;
    if (!Number.isFinite(ms)) continue;
    if (latest === null || ms > latest) latest = ms;
  }
  return latest;
}

/** 四科风险：到期卡最重，其次是未掌握比例与低正确率。 */
function weakestOf(board: Exam408CardStatsBoard | null): Exam408LoopSubjectInsight | null {
  if (!board || !Array.isArray(board.subjects) || board.subjects.length === 0) return null;
  const rows: Exam408LoopSubjectInsight[] = [];
  for (const subject of board.subjects) {
    const key = typeof subject?.subjectKey === "string" ? subject.subjectKey.trim() : "";
    if (!key) continue;
    const cards = count(subject.cards);
    if (cards <= 0) continue;
    const due = count(subject.dueCount);
    const mastered = Math.min(cards, count(subject.masteredCount));
    const accuracy = percent(subject.accuracy);
    const unmasteredRatio = (cards - mastered) / cards;
    const risk =
      due * 3.2 + unmasteredRatio * 34 + (accuracy === null ? 18 : (100 - accuracy) * 0.58);
    rows.push({
      key,
      title: typeof subject.title === "string" && subject.title.trim() ? subject.title : key,
      cards,
      due,
      mastered,
      accuracy,
      risk: Math.round(risk * 10) / 10,
    });
  }
  if (rows.length === 0) return null;
  rows.sort((a, b) => {
    if (b.risk !== a.risk) return b.risk - a.risk;
    if (b.due !== a.due) return b.due - a.due;
    return a.mastered / a.cards - b.mastered / b.cards;
  });
  return rows[0] ?? null;
}

/**
 * 生成今日下一步。优先级按“记忆风险 → 启动成本 → 质量反馈 → 周节奏”排列：
 * 到期卡不清会直接遗忘；今天还没开始就先做低门槛刷卡；正确率低先复盘；
 * 一周没做套卷再补限时训练；其余时间回到精读。
 */
export function exam408LoopSnapshot(input: {
  board: Exam408CardStatsBoard | null;
  attempts: readonly PaperAttemptRecord[];
  nowMs?: number;
}): Exam408LoopSnapshot {
  const board = input.board;
  const nowMs = Number.isFinite(input.nowMs) ? (input.nowMs as number) : Date.now();
  const due = count(board?.totals?.dueCount);
  const newCount = count(board?.totals?.newCount);
  const todayDone = count(board?.today?.done);
  const todayCorrect = count(board?.today?.correct);
  const todayWrong = count(board?.today?.wrong);
  const judgedToday = todayCorrect + todayWrong;
  const accuracy =
    percent(board?.today?.accuracy) ?? (judgedToday > 0 ? Math.round((todayCorrect / judgedToday) * 100) : null);
  const paperCount = Array.isArray(input.attempts) ? input.attempts.length : 0;
  const latest = latestPaperMs(input.attempts ?? []);
  const daysSincePaper =
    latest === null ? null : Math.max(0, Math.floor((nowMs - latest) / (24 * 60 * 60 * 1000)));
  const weakestSubject = weakestOf(board);

  let next: Exam408LoopNext;
  if (!board) {
    next = {
      key: "preview",
      title: "先用 15 分钟读一节",
      reason: "学习记录还没同步好。先读一节精读，带着 3 个关键词再进入刷卡。",
      cta: "去精读",
      target: "study",
    };
  } else if (due > 0) {
    next = {
      key: "recall",
      title: due >= 5 ? `先清 ${due} 张到期卡` : "先把到期卡过一遍",
      reason: "到期卡优先于新内容；现在回忆一次，比继续往后读更能守住已学会的部分。",
      cta: "开始间隔复习",
      target: "drill",
    };
  } else if (todayDone === 0) {
    next = {
      key: "practice",
      title: `先完成今天的 ${EXAM408_LOOP_DAILY_CARDS} 张卡`,
      reason: "今天还没有刷卡。先用 10 分钟完成一轮主动回忆，再决定要不要读新内容。",
      cta: "去刷卡",
      target: "drill",
    };
  } else if (accuracy !== null && judgedToday >= 5 && accuracy < 70) {
    next = {
      key: "review",
      title: `正确率 ${accuracy}%，先复盘再继续`,
      reason: "错题不是再刷一遍就会了。先分清是概念、记忆、计算还是审题问题。",
      cta: "去易错本",
      target: "mistake",
    };
  } else if (daysSincePaper === null || daysSincePaper >= EXAM408_LOOP_PAPER_GAP_DAYS) {
    next = {
      key: "paper",
      title: "本周补一套限时真题",
      reason:
        daysSincePaper === null
          ? "还没有套卷记录。限时整套能暴露真实的时间分配和跨章失分。"
          : `已经 ${daysSincePaper} 天没做整套卷，今天适合用一套题校准节奏。`,
      cta: "去历年真题",
      target: "papers",
    };
  } else if (todayDone < EXAM408_LOOP_DAILY_CARDS) {
    next = {
      key: "practice",
      title: `再刷 ${EXAM408_LOOP_DAILY_CARDS - todayDone} 张就完成今日目标`,
      reason: "今日正确率已经稳定，继续把刷卡目标做完，再进入精读或套卷。",
      cta: "继续刷卡",
      target: "drill",
    };
  } else {
    next = {
      key: "preview",
      title: "今天的基础任务已完成，读一节新内容",
      reason: "巩固已经完成。现在用精读扩展边界，读完后把新疑问带回下一轮刷卡。",
      cta: "去精读",
      target: "study",
    };
  }

  return {
    due,
    newCount,
    todayDone,
    todayGoal: EXAM408_LOOP_DAILY_CARDS,
    accuracy,
    judgedToday,
    paperCount,
    daysSincePaper,
    weakestSubject,
    next,
  };
}

/** 页面与入口共用的目标路由（集中一处，避免学习方法文案和跳转漂移）。 */
export function exam408LoopHref(target: Exam408LoopTarget): string {
  switch (target) {
    case "drill":
      return "/exam-408-drill";
    case "mistake":
      return "/exam-408-drill?scope=mistake";
    case "papers":
      return "/exam-408?tab=papers";
    case "history":
      return "/exam-408-paper-history";
    case "study":
    default:
      return "/exam-408-study";
  }
}
