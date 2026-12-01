import { describe, expect, it } from "vitest";
import type { CareerReadiness, JobLearningPlan, SkillGapItem } from "@learn-workbench/shared";
import {
  buildDiagnosis,
  buildNextActions,
  ensurePulseDays,
  formatHours,
  formatWeeks,
  rankGapSkills,
  summarizeFocus,
  summarizeSkills,
  taskCompletionPercent,
  type PulseDay,
} from "./insight-model";

const readiness: CareerReadiness = {
  targetRole: "前端开发工程师",
  overall: 42,
  matchedJobs: 3,
  dimensions: [
    { key: "skill", label: "技能", score: 40, weight: 0.4, detail: "" },
    { key: "project", label: "项目", score: 20, weight: 0.3, detail: "" },
    { key: "resume", label: "简历", score: 50, weight: 0.15, detail: "" },
    { key: "interview", label: "面试", score: 60, weight: 0.15, detail: "" },
  ],
};

function days(values: number[], tasks: Array<[number, number] | []> = []): PulseDay[] {
  return values.map((focusMinutes, index) => {
    const date = new Date(Date.UTC(2026, 11, 2 - (values.length - 1 - index))).toISOString().slice(0, 10);
    const [tasksTotal = 0, tasksDone = 0] = tasks[index] ?? [];
    return { date, focusMinutes, tasksTotal, tasksDone };
  });
}

function gap(skill: string, phaseId = 1): SkillGapItem {
  return {
    skill,
    topicId: 1,
    topicTitle: `${skill} 入门`,
    estimateHours: 4,
    enrollable: true,
    phaseId,
    phaseTitle: `阶段 ${phaseId}`,
    phaseKey: `p-${phaseId}`,
  };
}

describe("summarizeFocus", () => {
  it("分别统计近 7 天与前 7 天，并忽略负数", () => {
    const summary = summarizeFocus(days([10, 20, 0, 30, 0, 0, 0, 20, 20, 20, 20, 20, 10, 10], [[], [], [], [], [], [], [], [2, 1], [3, 2]]));
    expect(summary.weekMinutes).toBe(120);
    expect(summary.previousWeekMinutes).toBe(60);
    expect(summary.deltaPercent).toBe(100);
    expect(summary.activeDays).toBe(7);
    expect(summary.weekTasksTotal).toBe(5);
    expect(summary.weekTasksDone).toBe(3);
    expect(summary.bestDay?.focusMinutes).toBe(20);
  });

  it("上周为 0 时不伪造百分比", () => {
    const falling = summarizeFocus(days([0, 25, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    expect(falling.weekMinutes).toBe(0);
    expect(falling.previousWeekMinutes).toBe(25);
    expect(falling.deltaPercent).toBe(-100);
    const fresh = summarizeFocus(days([0, 0, 0, 0, 0, 0, 0, 25, 0, 0, 0, 0, 0, 0]));
    expect(fresh.weekMinutes).toBe(25);
    expect(fresh.previousWeekMinutes).toBe(0);
    expect(fresh.deltaPercent).toBeNull();
    expect(summarizeFocus(days([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).deltaPercent).toBeNull();
  });

  it("任务完成率在无任务时为 null", () => {
    expect(taskCompletionPercent({ weekTasksTotal: 0, weekTasksDone: 0 })).toBeNull();
    expect(taskCompletionPercent({ weekTasksTotal: 4, weekTasksDone: 3 })).toBe(75);
  });
});

describe("buildDiagnosis", () => {
  const focus = summarizeFocus(days([30, 0, 0, 0, 0, 0, 0, 30, 0, 0, 0, 0, 0, 0]));

  it("空画像优先提示建立基线", () => {
    const result = buildDiagnosis({
      readiness, focus, skillCount: 0, dueReviews: 20, topGapSkill: "Git", totalGapHours: 10, gapCount: 2,
    });
    expect(result.code).toBe("empty-profile");
  });

  it("没有本周学习记录时先恢复节奏", () => {
    const result = buildDiagnosis({
      readiness, focus: summarizeFocus(days(Array(14).fill(0))), skillCount: 3, dueReviews: 0,
      topGapSkill: "Git", totalGapHours: 10, gapCount: 2,
    });
    expect(result.code).toBe("no-study");
  });

  it("复习积压优先于岗位缺口", () => {
    const result = buildDiagnosis({
      readiness, focus, skillCount: 3, dueReviews: 12, topGapSkill: "Git", totalGapHours: 10, gapCount: 2,
    });
    expect(result.code).toBe("review");
    expect(result.detail).toContain("12");
  });

  it("低准备度时给出岗位差距与第一项缺口", () => {
    const result = buildDiagnosis({
      readiness, focus, skillCount: 3, dueReviews: 2, topGapSkill: "Git", totalGapHours: 10, gapCount: 2,
    });
    expect(result.code).toBe("gap");
    expect(result.headline).toContain("前端开发工程师");
    expect(result.detail).toContain("Git");
    expect(result.detail).toContain("10 小时");
  });

  it("准备度足够高时回到稳态建议", () => {
    const result = buildDiagnosis({
      readiness: { ...readiness, overall: 78 }, focus, skillCount: 8, dueReviews: 1,
      topGapSkill: null, totalGapHours: 0, gapCount: 0,
    });
    expect(result.code).toBe("steady");
  });
});

describe("rankGapSkills", () => {
  it("按学习顺序展开并去重", () => {
    const plan: JobLearningPlan = {
      job: { id: 1, title: "前端", company: "A", city: "杭州", salaryText: "", education: "", experience: "" },
      match: 40,
      totalHours: 16,
      estimatedWeeks: 2,
      phases: [
        { phaseId: 1, phaseTitle: "基础", phaseKey: "p1", sortOrder: 1, hours: 8, skills: [gap("git", 1), gap("sql", 1)] },
        { phaseId: 2, phaseTitle: "进阶", phaseKey: "p2", sortOrder: 2, hours: 8, skills: [gap("Git", 2), gap("react", 2)] },
      ],
      gaps: [gap("git", 1), gap("sql", 1), gap("react", 2)],
    };
    expect(rankGapSkills(plan, 3).map((item) => item.skill)).toEqual(["git", "sql", "react"]);
  });

  it("没有计划时返回空数组", () => {
    expect(rankGapSkills(null)).toEqual([]);
  });
});

describe("summarizeSkills", () => {
  it("优势只保留 Lv3+，并按等级降序", () => {
    const result = summarizeSkills([
      { id: 1, name: "linux", category: "ops", level: 3 },
      { id: 2, name: "sql", category: "data", level: 4 },
      { id: 3, name: "git", category: "soft", level: 2 },
    ]);
    expect(result.total).toBe(3);
    expect(result.strengths.map((skill) => skill.displayName)).toEqual(["SQL", "Linux"]);
    expect(result.strengths[0].categoryLabel).toBe("数据");
    expect(result.distribution[4].count).toBe(1);
  });
});

describe("展示文案", () => {
  it("零时长不显示约 0 小时", () => {
    expect(formatHours(0)).toBe("时长待估");
    expect(formatHours(4)).toBe("4 小时");
    expect(formatHours(0.5)).toBe("30 分钟");
    expect(formatWeeks(0)).toBe("待评估");
  });

  it("next actions 按优先级截断，且空画像给出去完善入口", () => {
    const actions = buildNextActions({
      focus: summarizeFocus(days([0, 0, 0, 0, 0, 0, 0])),
      dueReviews: 3,
      exam408Due: 12,
      todayUndone: 2,
      topGapSkill: "Git",
      topGapHours: 4,
      marketGapCount: 2,
      hasPlan: true,
      skillCount: 0,
    });
    expect(actions[0].key).toBe("profile");
    expect(actions).toHaveLength(4);
    expect(actions.map((action) => action.key)).toContain("review");
  });
});

describe("ensurePulseDays", () => {
  it("按最后一天补齐固定天数", () => {
    const result = ensurePulseDays([{ date: "2026-12-02", focusMinutes: 25, tasksTotal: 1, tasksDone: 1 }], 3);
    expect(result.map((day) => day.date)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(result[2].focusMinutes).toBe(25);
    expect(result[0].focusMinutes).toBe(0);
  });
});



describe("computeFocusStreak", () => {
  const day = (date: string, focusMinutes: number) => ({ date, focusMinutes, tasksTotal: 0, tasksDone: 0 });

  it("从今天往回数连续有专注的天数", async () => {
    const { computeFocusStreak } = await import("./insight-model");
    expect(computeFocusStreak([day("2026-11-30", 30), day("2026-12-01", 25), day("2026-12-02", 9)])).toBe(3);
  });

  it("今天还没开始时不提前断签", async () => {
    const { computeFocusStreak } = await import("./insight-model");
    expect(computeFocusStreak([day("2026-12-01", 25), day("2026-12-02", 0)])).toBe(1);
  });

  it("中断后只统计最近一段，空数据为 0", async () => {
    const { computeFocusStreak } = await import("./insight-model");
    expect(computeFocusStreak([day("2026-11-28", 10), day("2026-11-29", 0), day("2026-11-30", 20), day("2026-12-01", 0), day("2026-12-02", 0)])).toBe(0);
    expect(computeFocusStreak([])).toBe(0);
  });
});

describe("buildLearningAdvice", () => {
  it("到期复习优先，其次处理低正确率与节奏", async () => {
    const { buildLearningAdvice } = await import("./insight-model");
    const advice = buildLearningAdvice({ dueReviews: 12, examAccuracy: 48, activeDays: 1, mastery: 30, totalReviews: 40 });
    expect(advice.map((item) => item.key)).toEqual(["review", "accuracy", "rhythm"]);
  });

  it("健康状态给出稳态建议", async () => {
    const { buildLearningAdvice } = await import("./insight-model");
    const advice = buildLearningAdvice({ dueReviews: 0, examAccuracy: 82, activeDays: 6, mastery: 70, totalReviews: 40 });
    expect(advice[0].key).toBe("steady");
  });

  it("只有一个紧急结论时，用真实任务与专注数据补足建议", async () => {
    const { buildLearningAdvice } = await import("./insight-model");
    const advice = buildLearningAdvice({
      dueReviews: 12,
      examAccuracy: null,
      activeDays: 3,
      mastery: 60,
      totalReviews: 20,
      todayMinutes: 0,
      weekTasksTotal: 2,
      weekTasksDone: 0,
    });
    expect(advice.map((item) => item.key)).toEqual(["review", "tasks", "today"]);
    expect(advice[1].title).toContain("0/2");
  });

  it("建议最多三条，任务完成过半时不再补任务建议", async () => {
    const { buildLearningAdvice } = await import("./insight-model");
    const advice = buildLearningAdvice({
      dueReviews: 0,
      examAccuracy: 40,
      activeDays: 1,
      mastery: 30,
      totalReviews: 20,
      todayMinutes: 25,
      weekTasksTotal: 4,
      weekTasksDone: 3,
    });
    expect(advice).toHaveLength(3);
    expect(advice.map((item) => item.key)).toEqual(["accuracy", "rhythm", "mastery"]);
  });
});
