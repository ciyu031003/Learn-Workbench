import { describe, expect, it } from "vitest";

import { resolveMomentumRecommendation, type MomentumInput } from "./learn-momentum-model";

const base: MomentumInput = {
  goalReached: false,
  streak: 0,
  reviewDue: 0,
  reviewReady: true,
  openTaskCount: 0,
  doneTaskCount: 0,
  totalTaskCount: 0,
  nextTaskTitle: null,
  resume: null,
};

describe("今日动量推荐优先级", () => {
  it("到期复习永远排在今日任务之前", () => {
    const r = resolveMomentumRecommendation({
      ...base,
      reviewDue: 7,
      openTaskCount: 2,
      doneTaskCount: 1,
      totalTaskCount: 3,
      nextTaskTitle: "学习 Git",
    });
    expect(r.action).toBe("review");
    expect(r.title).toContain("7 个到期复习");
    expect(r.meta).not.toContain("连续");
  });

  it("没有到期复习时优先推今日未完成任务", () => {
    const r = resolveMomentumRecommendation({
      ...base,
      openTaskCount: 2,
      doneTaskCount: 1,
      totalTaskCount: 3,
      nextTaskTitle: "学习 Git",
      streak: 4,
    });
    expect(r.action).toBe("tasks");
    expect(r.title).toBe("学习 Git");
    expect(r.meta).toBe("今日 1/3 已完成 · 还剩 2 项 · 连续 4 天");
    expect(r.cta).toBe("接着完成");
  });

  it("未登录 / 离线时跳过复习，回落今日任务或继续阅读", () => {
    const r = resolveMomentumRecommendation({
      ...base,
      reviewReady: false,
      reviewDue: 9,
      resume: { title: "继续读 CSS 布局", meta: "还剩 12 分钟", cta: "继续阅读" },
    });
    expect(r.action).toBe("resume");
    expect(r.title).toBe("继续读 CSS 布局");
  });

  it("没有任何上下文时回落 408 速刷", () => {
    const r = resolveMomentumRecommendation(base);
    expect(r.action).toBe("exam408");
    expect(r.title).toBe("408 速刷 10 题");
  });

  it("今日目标达成后改写 kicker / meta，但不丢失下一步动作", () => {
    const r = resolveMomentumRecommendation({
      ...base,
      goalReached: true,
      streak: 6,
      openTaskCount: 1,
      doneTaskCount: 0,
      totalTaskCount: 1,
      nextTaskTitle: "学习 SQL",
    });
    expect(r.action).toBe("tasks");
    expect(r.title).toBe("学习 SQL");
    expect(r.kicker).toBe("今日目标已达成");
    expect(r.meta).toBe("连续 6 天 · 想加练一组也随时可以");
  });
});
