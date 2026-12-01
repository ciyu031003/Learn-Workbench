import { describe, expect, it } from "vitest";
import type { JobLearningPlan } from "@learn-workbench/shared";
import {
  buildCapabilityModules,
  pickDefaultJob,
  planSkillGaps,
  skillDistribution,
  summarizeStrengths,
  toDiagnosisJobs,
} from "./career-diagnosis";

const plan: JobLearningPlan = {
  job: { id: 1, title: "前端", company: "A", city: "杭州", salaryText: "20K", education: "本科", experience: "1-3年" },
  match: 45,
  totalHours: 10,
  estimatedWeeks: 1,
  phases: [
    {
      phaseId: 2,
      phaseTitle: "工程化",
      phaseKey: "p2",
      sortOrder: 2,
      hours: 4,
      skills: [
        { skill: "git", topicId: 1, topicTitle: "Git 协作", estimateHours: 4, enrollable: true, phaseId: 2, phaseTitle: "工程化", phaseKey: "p2" },
      ],
    },
    {
      phaseId: 3,
      phaseTitle: "数据库",
      phaseKey: "p3",
      sortOrder: 3,
      hours: 6,
      skills: [
        { skill: "sql", topicId: 2, topicTitle: "SQL 进阶", estimateHours: 6, enrollable: true, phaseId: 3, phaseTitle: "数据库", phaseKey: "p3" },
        { skill: "SQL", topicId: 2, topicTitle: "SQL 进阶", estimateHours: 6, enrollable: true, phaseId: 3, phaseTitle: "数据库", phaseKey: "p3" },
      ],
    },
  ],
  gaps: [
    { skill: "git", topicId: 1, topicTitle: "Git 协作", estimateHours: 4, enrollable: true, phaseId: 2, phaseTitle: "工程化", phaseKey: "p2" },
    { skill: "sql", topicId: 2, topicTitle: "SQL 进阶", estimateHours: 6, enrollable: true, phaseId: 3, phaseTitle: "数据库", phaseKey: "p3" },
  ],
};

describe("toDiagnosisJobs", () => {
  it("归一化数字并按匹配度排序，过滤无效岗位", () => {
    const jobs = toDiagnosisJobs([
      { jobId: "2", title: "安全", overall: 30, missingSkills: [{ skill: "linux" }] },
      { jobId: 1, title: "前端", overall: 45, matchedSkills: [{ skill: "git", hit: true }, { skill: "sql", hit: false }] },
      { jobId: 0, title: "坏数据", overall: 90 },
    ]);
    expect(jobs.map((job) => job.title)).toEqual(["前端", "安全"]);
    expect(jobs[0].matchedSkills).toEqual(["Git"]);
    expect(jobs[0].missingSkills).toEqual([]);
  });
});

describe("pickDefaultJob", () => {
  it("优先选有明确缺口的岗位", () => {
    const jobs = toDiagnosisJobs([
      { jobId: 1, title: "A", overall: 80 },
      { jobId: 2, title: "B", overall: 50, missingSkills: [{ skill: "git" }] },
    ]);
    expect(pickDefaultJob(jobs)?.title).toBe("B");
    expect(pickDefaultJob([])).toBeNull();
  });
});

describe("buildCapabilityModules", () => {
  it("按阶段分组、去重，并挂接用户当前等级", () => {
    const modules = buildCapabilityModules(plan, [{ name: "Git", level: 2, category: "soft" }]);
    expect(modules).toHaveLength(2);
    expect(modules[0].title).toBe("工程化");
    expect(modules[0].skills[0].displayName).toBe("Git");
    expect(modules[0].skills[0].currentLevel).toBe(2);
    expect(modules[1].skills).toHaveLength(1);
    expect(modules[1].skills[0].currentLevel).toBeNull();
  });

  it("没有计划时返回空数组", () => {
    expect(buildCapabilityModules(null, [])).toEqual([]);
  });
});

describe("summarizeStrengths / distribution", () => {
  it("只保留 Lv3+ 并按等级降序", () => {
    const strengths = summarizeStrengths([
      { id: 1, name: "linux", category: "ops", level: 3 },
      { id: 2, name: "sql", category: "data", level: 4 },
      { id: 3, name: "git", category: "soft", level: 2 },
    ]);
    expect(strengths.map((skill) => skill.displayName)).toEqual(["SQL", "Linux"]);
    expect(skillDistribution([{ level: 4 }, { level: 4 }, { level: 2 }])[4].count).toBe(2);
  });
});

describe("planSkillGaps", () => {
  it("生成 enroll 入参并去重", () => {
    expect(planSkillGaps(plan)).toEqual([
      { skill: "git", topicId: 1, hours: 4 },
      { skill: "sql", topicId: 2, hours: 6 },
    ]);
  });
});
