import type { JobLearningPlan, SkillGapItem } from "@learn-workbench/shared";
import { formatSkillName, skillCategoryLabel } from "@/lib/skill-labels";

export interface DiagnosisJob {
  jobId: number;
  title: string;
  company: string;
  city: string;
  salaryText: string;
  overall: number;
  gapHours: number;
  matchedSkills: string[];
  missingSkills: string[];
}

export interface CapabilitySkill {
  key: string;
  skill: string;
  displayName: string;
  category: string | null;
  categoryLabel: string;
  currentLevel: number | null;
  hours: number | null;
  topicTitle: string | null;
  enrollable: boolean;
  phaseTitle: string | null;
  raw: SkillGapItem;
}

export interface CapabilityModule {
  key: string;
  title: string;
  hours: number;
  skills: CapabilitySkill[];
}

export interface SkillStrength {
  id: number;
  name: string;
  displayName: string;
  category: string;
  categoryLabel: string;
  level: number;
}

export function toDiagnosisJobs(
  raw: readonly {
    jobId: number | string;
    title: string;
    company?: string | null;
    city?: string | null;
    salaryText?: string | null;
    overall?: number | null;
    gapHours?: number | null;
    matchedSkills?: readonly { skill: string; hit?: boolean }[];
    missingSkills?: readonly { skill: string }[];
  }[]
): DiagnosisJob[] {
  return raw
    .map((job) => ({
      jobId: Number(job.jobId),
      title: job.title,
      company: job.company ?? "",
      city: job.city ?? "",
      salaryText: job.salaryText ?? "",
      overall: Math.max(0, Math.min(100, Math.round(Number(job.overall) || 0))),
      gapHours: Math.max(0, Math.round(Number(job.gapHours) || 0)),
      matchedSkills: (job.matchedSkills ?? [])
        .filter((skill) => skill.hit !== false)
        .map((skill) => formatSkillName(skill.skill)),
      missingSkills: (job.missingSkills ?? []).map((skill) => formatSkillName(skill.skill)),
    }))
    .filter((job) => Number.isInteger(job.jobId) && job.jobId > 0 && job.title.trim().length > 0)
    .sort((a, b) => b.overall - a.overall || a.gapHours - b.gapHours);
}

/** 默认选中：优先有明确缺口的最高匹配岗位；否则第一个。 */
export function pickDefaultJob(jobs: readonly DiagnosisJob[]): DiagnosisJob | null {
  return jobs.find((job) => job.missingSkills.length > 0) ?? jobs[0] ?? null;
}

const keyOf = (name: string) => name.trim().toLowerCase();

/** 岗位学习计划 → 按路线图阶段编号的学习模块。 */
export function buildCapabilityModules(
  plan: JobLearningPlan | null,
  skills: readonly { name: string; level: number; category?: string }[]
): CapabilityModule[] {
  if (!plan) return [];
  const profile = new Map(skills.map((skill) => [keyOf(skill.name), skill]));
  return plan.phases
    .filter((phase) => phase.skills.length > 0)
    .map((phase, index) => {
      const seen = new Set<string>();
      const items: CapabilitySkill[] = [];
      for (const gap of phase.skills) {
        const key = keyOf(gap.skill);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const current = profile.get(key);
        items.push({
          key: `${phase.phaseId ?? "other"}-${key}`,
          skill: gap.skill,
          displayName: formatSkillName(gap.skill),
          category: current?.category ?? null,
          categoryLabel: skillCategoryLabel(current?.category),
          currentLevel: current ? Math.max(0, Math.min(5, Math.round(current.level))) : null,
          hours: gap.estimateHours ?? null,
          topicTitle: gap.topicTitle ?? null,
          enrollable: Boolean(gap.enrollable),
          phaseTitle: gap.phaseTitle ?? null,
          raw: gap,
        });
      }
      return {
        key: phase.phaseId != null ? `phase-${phase.phaseId}` : `other-${index}`,
        title: phase.phaseTitle?.trim() || "其他学习内容",
        hours: Math.max(0, Number(phase.hours) || 0),
        skills: items,
      };
    })
    .filter((module) => module.skills.length > 0);
}

export function summarizeStrengths(
  skills: readonly { id: number; name: string; category: string; level: number }[],
  minLevel = 3
): SkillStrength[] {
  return skills
    .map((skill) => ({
      id: Number(skill.id),
      name: skill.name,
      displayName: formatSkillName(skill.name),
      category: skill.category,
      categoryLabel: skillCategoryLabel(skill.category),
      level: Math.max(0, Math.min(5, Math.round(Number(skill.level) || 0))),
    }))
    .filter((skill) => skill.level >= minLevel)
    .sort((a, b) => b.level - a.level || a.displayName.localeCompare(b.displayName, "zh"));
}

export function skillDistribution(
  skills: readonly { level: number }[]
): { level: number; count: number }[] {
  return Array.from({ length: 6 }, (_, level) => ({
    level,
    count: skills.filter((skill) => Math.round(Number(skill.level) || 0) === level).length,
  }));
}

export function planSkillGaps(plan: JobLearningPlan | null): { skill: string; topicId: number | null; hours: number }[] {
  if (!plan) return [];
  const seen = new Set<string>();
  const out: { skill: string; topicId: number | null; hours: number }[] = [];
  for (const gap of plan.gaps) {
    const key = keyOf(gap.skill);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ skill: gap.skill, topicId: gap.topicId ?? null, hours: gap.estimateHours ?? 4 });
  }
  return out;
}
