import { describe, expect, it } from "vitest";
import type { Exam408CardStatsBoard } from "@/lib/exam-408-cards";
import type { PaperAttemptRecord } from "@/lib/paper-history";
import {
  EXAM408_LOOP_DAILY_CARDS,
  exam408LoopHref,
  exam408LoopSnapshot,
} from "@/lib/exam-408-learning-loop";

function board(overrides: Partial<Exam408CardStatsBoard> = {}): Exam408CardStatsBoard {
  return {
    totals: { cards: 100, newCount: 40, dueCount: 0, learningCount: 10, masteredCount: 50 },
    today: { done: 0, correct: 0, wrong: 0, accuracy: null },
    streak: 3,
    subjects: [],
    ...overrides,
  };
}

const NOW = Date.parse("2026-12-03T12:00:00+08:00");

function paper(daysAgo: number): PaperAttemptRecord {
  const submittedAt = new Date(NOW - daysAgo * 24 * 60 * 60 * 1000).toISOString();
  return {
    id: "p" + daysAgo,
    year: 2026,
    score: 90,
    totalScore: 130,
    correct: 30,
    wrong: 10,
    unanswered: 0,
    durationSeconds: 7200,
    startedAt: submittedAt,
    submittedAt,
    byPoint: [],
    bySubject: [],
  };
}

describe("exam408LoopSnapshot（408 学习闭环下一步）", () => {
  it("没有学习板时先引导精读，不伪造统计", () => {
    const snap = exam408LoopSnapshot({ board: null, attempts: [], nowMs: NOW });
    expect(snap.next.key).toBe("preview");
    expect(snap.next.target).toBe("study");
    expect(snap.accuracy).toBeNull();
    expect(snap.daysSincePaper).toBeNull();
  });

  it("有到期卡时优先间隔复习", () => {
    const snap = exam408LoopSnapshot({
      board: board({ totals: { cards: 100, newCount: 30, dueCount: 8, learningCount: 20, masteredCount: 40 } }),
      attempts: [paper(1)],
      nowMs: NOW,
    });
    expect(snap.due).toBe(8);
    expect(snap.next.key).toBe("recall");
    expect(snap.next.title).toContain("8");
    expect(snap.next.target).toBe("drill");
  });

  it("今天没刷卡时给低门槛启动动作", () => {
    const snap = exam408LoopSnapshot({ board: board(), attempts: [paper(1)], nowMs: NOW });
    expect(snap.next.key).toBe("practice");
    expect(snap.next.title).toContain(String(EXAM408_LOOP_DAILY_CARDS));
  });

  it("今日正确率偏低且样本足够时先做错因复盘", () => {
    const snap = exam408LoopSnapshot({
      board: board({ today: { done: 10, correct: 6, wrong: 4, accuracy: 0.6 } }),
      attempts: [paper(1)],
      nowMs: NOW,
    });
    expect(snap.accuracy).toBe(60);
    expect(snap.next.key).toBe("review");
    expect(snap.next.target).toBe("mistake");
  });

  it("正确率样本不足时不误判，继续完成刷卡目标", () => {
    const snap = exam408LoopSnapshot({
      board: board({ today: { done: 3, correct: 2, wrong: 1, accuracy: 0.67 } }),
      attempts: [paper(1)],
      nowMs: NOW,
    });
    expect(snap.next.key).toBe("practice");
  });

  it("七天没做套卷时提示补一套限时真题", () => {
    const snap = exam408LoopSnapshot({
      board: board({
        totals: { cards: 100, newCount: 30, dueCount: 0, learningCount: 20, masteredCount: 60 },
        today: { done: 10, correct: 9, wrong: 1, accuracy: 0.9 },
      }),
      attempts: [paper(8)],
      nowMs: NOW,
    });
    expect(snap.daysSincePaper).toBe(8);
    expect(snap.next.key).toBe("paper");
    expect(snap.next.target).toBe("papers");
  });

  it("薄弱科目综合到期、未掌握与正确率排序", () => {
    const snap = exam408LoopSnapshot({
      board: board({
        subjects: [
          {
            subjectKey: "data-structure",
            title: "数据结构",
            cards: 40,
            newCount: 5,
            dueCount: 0,
            learningCount: 5,
            masteredCount: 30,
            doneToday: 5,
            correctToday: 5,
            accuracy: 0.95,
          },
          {
            subjectKey: "operating-system",
            title: "操作系统",
            cards: 40,
            newCount: 10,
            dueCount: 8,
            learningCount: 10,
            masteredCount: 12,
            doneToday: 5,
            correctToday: 2,
            accuracy: 0.4,
          },
        ],
      }),
      attempts: [],
      nowMs: NOW,
    });
    expect(snap.weakestSubject?.key).toBe("operating-system");
    expect(snap.weakestSubject?.due).toBe(8);
  });

  it("脏数据不抛异常，未来时间按 0 天处理；目标路由集中稳定", () => {
    const snap = exam408LoopSnapshot({
      board: board({
        totals: { cards: -1, newCount: Number.NaN, dueCount: -4, learningCount: 0, masteredCount: 0 },
        today: { done: -2, correct: Number.NaN, wrong: 0, accuracy: Number.NaN },
      }),
      attempts: [paper(-2)],
      nowMs: NOW,
    });
    expect(snap.due).toBe(0);
    expect(snap.todayDone).toBe(0);
    expect(snap.daysSincePaper).toBe(0);
    expect(exam408LoopHref("mistake")).toBe("/exam-408-drill?scope=mistake");
    expect(exam408LoopHref("papers")).toBe("/exam-408?tab=papers");
  });
});
