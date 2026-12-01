"use client";

/**
 * 岗位能力诊断（Web 专属）。
 *
 * 与移动端共享同一账号与同一批 API：
 *  - /api/profile/readiness  四维准备度
 *  - /api/profile/skills     技能画像
 *  - /api/jobs/radar         岗位匹配
 *  - /api/jobs/:id/plan      按路线图阶段的学习计划
 *  - /api/jobs/gaps/enroll   缺口 → 今日任务
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { CareerReadiness, JobLearningPlan, UserSkillView } from "@learn-workbench/shared/schemas";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EnrollGapsButton } from "@/components/insights/enroll-gaps-button";
import { CapabilityRadar } from "@/components/insights/radar-chart";
import { useToastStore } from "@/store/toast-store";
import { cn } from "@/lib/utils";
import { formatHours, formatWeeks } from "@/lib/insight-model";
import {
  buildCapabilityModules,
  pickDefaultJob,
  planSkillGaps,
  skillDistribution,
  summarizeStrengths,
  toDiagnosisJobs,
  type DiagnosisJob,
} from "@/lib/career-diagnosis";
import { formatSkillName, skillLevelLabel } from "@/lib/skill-labels";
import {
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  Check,
  ChevronRight,
  RefreshCw,
  Sparkles,
  Target,
} from "lucide-react";

interface RadarPayload {
  top?: Parameters<typeof toDiagnosisJobs>[0];
  targetRole?: string | null;
  counts?: { matched?: number };
}

interface MarketGapPayload {
  gaps?: { skill: string; jobCount: number; estimateHours: number | null; topicTitle: string | null }[];
  totalJobs?: number;
}

function ScoreDonut({ value, label }: { value: number; label: string }) {
  const safe = Math.max(0, Math.min(100, Math.round(value)));
  const radius = 50;
  const length = 2 * Math.PI * radius;
  return (
    <div className="relative h-[124px] w-[124px] shrink-0">
      <svg viewBox="0 0 124 124" className="h-full w-full -rotate-90" role="img" aria-label={`${label} ${safe}%`}>
        <circle cx="62" cy="62" r={radius} fill="none" stroke="var(--color-border)" strokeWidth="6" />
        <circle
          cx="62"
          cy="62"
          r={radius}
          fill="none"
          stroke="var(--color-primary)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - safe / 100)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="ws-number text-[2rem] leading-none">{safe}%</span>
        <span className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.16em] text-muted-foreground">{label}</span>
      </div>
    </div>
  );
}

function LevelDots({ level }: { level: number | null }) {
  return (
    <span className="flex items-center gap-1" aria-label={level === null ? "未掌握" : `等级 ${level}`}>
      {Array.from({ length: 5 }, (_, index) => (
        <span
          key={index}
          className={cn(
            "h-1.5 w-1.5 rounded-full",
            level !== null && index < level ? "bg-primary" : "bg-border"
          )}
        />
      ))}
    </span>
  );
}

function StatCell({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="min-w-0 border-s border-border ps-4 first:border-s-0 first:ps-0">
      <p className="ws-eyebrow">{label}</p>
      <p className="ws-number mt-2 text-[1.7rem] leading-none">{value}</p>
      <p className="mt-1.5 text-[11px] text-muted-foreground">{note}</p>
    </div>
  );
}

export default function CareerPage() {
  const pushToast = useToastStore((state) => state.push);
  const [readiness, setReadiness] = useState<CareerReadiness | null>(null);
  const [skills, setSkills] = useState<UserSkillView[]>([]);
  const [jobs, setJobs] = useState<DiagnosisJob[]>([]);
  const [matchedJobs, setMatchedJobs] = useState(0);
  const [market, setMarket] = useState<MarketGapPayload>({ gaps: [] });
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [plan, setPlan] = useState<JobLearningPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [planLoading, setPlanLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  const planSeq = useRef(0);

  const loadPlan = useCallback(async (jobId: number) => {
    // 快速切换岗位时，只接受最后一次请求的结果，避免旧计划覆盖新岗位。
    const seq = planSeq.current + 1;
    planSeq.current = seq;
    setPlanLoading(true);
    setPlanError(null);
    setPlan(null);
    try {
      const response = await fetch(`/api/jobs/${jobId}/plan`, { cache: "no-store" });
      if (!response.ok) throw new Error("岗位学习计划暂时无法生成");
      const next = (await response.json()) as JobLearningPlan;
      if (seq !== planSeq.current) return;
      setPlan(next);
    } catch (cause) {
      if (seq !== planSeq.current) return;
      setPlan(null);
      setPlanError(cause instanceof Error ? cause.message : "岗位学习计划暂时无法生成");
    } finally {
      if (seq === planSeq.current) setPlanLoading(false);
    }
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [readinessRes, skillsRes, radarRes, marketRes] = await Promise.all([
        fetch("/api/profile/readiness", { cache: "no-store" }),
        fetch("/api/profile/skills", { cache: "no-store" }),
        fetch("/api/jobs/radar?limit=200", { cache: "no-store" }),
        fetch("/api/skills/gaps?limit=12", { cache: "no-store" }),
      ]);
      if (!readinessRes.ok) throw new Error("职业准备度加载失败");
      const readinessData = (await readinessRes.json()) as CareerReadiness;
      setReadiness(readinessData);

      if (skillsRes.ok) {
        const payload = (await skillsRes.json()) as { skills?: UserSkillView[] };
        setSkills(payload.skills ?? []);
      }
      if (marketRes.ok) setMarket((await marketRes.json()) as MarketGapPayload);

      let nextJobs: DiagnosisJob[] = [];
      if (radarRes.ok) {
        const radar = (await radarRes.json()) as RadarPayload;
        nextJobs = toDiagnosisJobs(radar.top ?? []);
        setMatchedJobs(Number(radar.counts?.matched) || nextJobs.length);
      }
      setJobs(nextJobs);
      const nextJob = pickDefaultJob(nextJobs);
      setSelectedJobId(nextJob?.jobId ?? null);
      if (nextJob) await loadPlan(nextJob.jobId);
      else setPlan(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "职业数据暂时没有加载出来");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loadPlan]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 首次进入同步服务端数据（既有模式）
    void load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    pushToast("诊断数据已刷新", "success");
  };

  const selectJob = (jobId: number) => {
    if (jobId === selectedJobId) return;
    setSelectedJobId(jobId);
    void loadPlan(jobId);
  };

  const selectedJob = jobs.find((job) => job.jobId === selectedJobId) ?? null;
  const modules = buildCapabilityModules(plan, skills);
  const strengths = summarizeStrengths(skills);
  const distribution = skillDistribution(skills);
  const allGaps = planSkillGaps(plan);
  const dimensions = readiness?.dimensions ?? [];
  const radarPoints = dimensions.map((dimension) => ({
    key: dimension.key,
    label: dimension.label,
    value: dimension.score,
  }));
  const missingCount = plan?.gaps.length ?? selectedJob?.missingSkills.length ?? 0;
  const totalHours = plan?.totalHours ?? selectedJob?.gapHours ?? 0;
  const maxDistribution = Math.max(1, ...distribution.map((item) => item.count));

  return (
    <div className="ws-page page-enter">
      <header className="ws-masthead">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="ws-eyebrow">CAREER DIAGNOSIS</span>
          <span className="h-px w-8 bg-border" aria-hidden />
          <span className="ws-eyebrow text-muted-foreground">岗位 × 能力 × 学习路径</span>
        </div>
        <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
          <div>
            <h1 className="ws-display max-w-[17ch] text-[2.5rem] leading-[1.04] tracking-[-0.03em] sm:text-[3.2rem]">
              你离目标岗位，差在哪一格。
            </h1>
            <p className="mt-4 max-w-[64ch] text-[0.95rem] leading-7 text-muted-foreground">
              先选岗位，再把要求拆成能力模块。已经具备的优势、尚未达标的技能、预计补齐时长，都在同一张图里。
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <Button type="button" size="sm" variant="secondary" onClick={refresh} loading={refreshing}>
                <RefreshCw className="size-4" /> 刷新诊断
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/career/skills">
                  维护技能画像 <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-5">
            <div className="text-right">
              <p className="ws-eyebrow">OVERALL READINESS</p>
              <p className="mt-2 max-w-[12rem] truncate text-sm font-semibold">{readiness?.targetRole ?? "正在读取目标岗位"}</p>
              <p className="mt-1 text-xs text-muted-foreground">{matchedJobs} 个在招岗位可匹配</p>
            </div>
            <ScoreDonut value={readiness?.overall ?? 0} label="READY" />
          </div>
        </div>

        <div className="ws-metric-row mt-8">
          <div className="ws-metric">
            <p className="ws-eyebrow">已具备优势</p>
            <p className="ws-number mt-3 text-[2.1rem] leading-none">{strengths.length}</p>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">Lv3 以上技能</p>
          </div>
          <div className="ws-metric">
            <p className="ws-eyebrow">待补能力</p>
            <p className="ws-number mt-3 text-[2.1rem] leading-none">{missingCount}</p>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
              {modules.length} 个学习模块
            </p>
          </div>
          <div className="ws-metric">
            <p className="ws-eyebrow">预计补齐</p>
            <p className="ws-number mt-3 text-[2.1rem] leading-none">{formatHours(totalHours)}</p>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
              {formatWeeks(plan?.estimatedWeeks ?? 0)}
            </p>
          </div>
          <div className="ws-metric">
            <p className="ws-eyebrow">市场信号</p>
            <p className="ws-number mt-3 text-[2.1rem] leading-none">{market.gaps?.length ?? 0}</p>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
              {market.totalJobs ?? 0} 个岗位参与统计
            </p>
          </div>
        </div>
      </header>

      {error ? (
        <section className="ws-panel border-danger/30 p-6">
          <p className="text-sm font-medium text-danger-strong">{error}</p>
          <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={refresh}>
            重试
          </Button>
        </section>
      ) : null}

      <section className="ws-panel">
        <div className="p-6 sm:p-7">
          <div className="mb-4 flex items-end justify-between gap-4 border-b border-border pb-3">
            <div className="flex items-baseline gap-3">
              <span className="ws-index text-[11px]">01</span>
              <h2 className="ws-display text-[1.45rem] leading-none">选择目标岗位</h2>
            </div>
            <Link href="/career/radar" className="group inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
              完整就业雷达 <ArrowUpRight className="size-3.5" />
            </Link>
          </div>

          {loading && jobs.length === 0 ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {[0, 1, 2].map((index) => (
                <div key={index} className="h-[86px] animate-pulse rounded-2xl border border-border bg-muted/40" />
              ))}
            </div>
          ) : jobs.length > 0 ? (
            <>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {jobs.map((job) => {
                  const active = job.jobId === selectedJobId;
                  return (
                    <button
                      key={job.jobId}
                      type="button"
                      onClick={() => selectJob(job.jobId)}
                      className={cn(
                        "min-w-[180px] shrink-0 rounded-2xl border px-4 py-3 text-left transition-colors",
                        active
                          ? "border-primary/35 bg-primary/8"
                          : "border-border bg-background hover:bg-muted/50"
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold">{job.title}</span>
                        <span className={cn("ws-number text-[1.15rem] leading-none", active ? "text-primary" : "text-muted-foreground")}>
                          {job.overall}%
                        </span>
                      </span>
                      <span className="mt-1 block truncate text-[11px] text-muted-foreground">
                        {job.company || "未知企业"} · {job.city || "城市不限"}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedJob ? (
                <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(260px,0.7fr)]">
                  <div>
                    <p className="ws-eyebrow">SELECTED ROLE</p>
                    <h3 className="ws-display mt-2 text-[2rem] leading-tight tracking-[-0.02em]">{selectedJob.title}</h3>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                      {selectedJob.company}
                      {selectedJob.city ? ` · ${selectedJob.city}` : ""}
                      {selectedJob.salaryText ? ` · ${selectedJob.salaryText}` : ""}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {selectedJob.matchedSkills.length > 0 ? (
                        selectedJob.matchedSkills.map((skill) => (
                          <span key={skill} className="ws-chip ws-chip-success">
                            <Check className="me-1 size-3" /> {formatSkillName(skill)}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground">该岗位还没有匹配到你的优势技能</span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4 border-t border-border pt-5 xl:border-s xl:border-t-0 xl:ps-7 xl:pt-0">
                    <StatCell label="匹配度" value={`${plan?.match ?? selectedJob.overall}%`} note="技能 + 城市 + 岗位契合" />
                    <StatCell label="缺口" value={`${missingCount} 项`} note={`${modules.length} 个模块`} />
                    <StatCell label="预计" value={formatHours(totalHours)} note={formatWeeks(plan?.estimatedWeeks ?? 0)} />
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex flex-col items-start gap-3 py-8">
              <p className="ws-display text-[1.4rem]">还没有可诊断的岗位</p>
              <p className="text-sm text-muted-foreground">先去就业雷达同步岗位，或完善目标岗位与技能画像。</p>
              <Button asChild size="sm" variant="secondary">
                <Link href="/career/radar">去就业雷达</Link>
              </Button>
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-12">
        <div className="ws-panel xl:col-span-7">
          <div className="p-6 sm:p-7">
            <div className="mb-4 flex items-end justify-between gap-4 border-b border-border pb-3">
              <div className="flex items-baseline gap-3">
                <span className="ws-index text-[11px]">02</span>
                <h2 className="ws-display text-[1.45rem] leading-none">能力地形</h2>
              </div>
              <span className="ws-eyebrow">4 DIMENSIONS</span>
            </div>
            {radarPoints.length >= 3 ? (
              <div className="grid items-center gap-6 sm:grid-cols-[minmax(0,1fr)_minmax(200px,0.9fr)]">
                <CapabilityRadar points={radarPoints} />
                <div className="divide-y divide-border border-t border-border">
                  {dimensions.map((dimension) => (
                    <div key={dimension.key} className="py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium">{dimension.label}</span>
                        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{dimension.score}%</span>
                      </div>
                      <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
                        <span className="block h-full rounded-full bg-primary/75" style={{ width: `${Math.max(2, dimension.score)}%` }} />
                      </div>
                      <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">{dimension.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="py-10 text-sm text-muted-foreground">记录技能、项目、简历与面试后，这里会生成四维能力雷达。</p>
            )}
          </div>
        </div>

        <div className="ws-panel xl:col-span-5">
          <div className="p-6 sm:p-7">
            <div className="mb-4 flex items-end justify-between gap-4 border-b border-border pb-3">
              <div className="flex items-baseline gap-3">
                <span className="ws-index text-[11px]">03</span>
                <h2 className="ws-display text-[1.45rem] leading-none">优势与短板</h2>
              </div>
              <Link href="/career/skills" className="ws-eyebrow hover:text-foreground">技能树</Link>
            </div>

            <div>
              <p className="ws-eyebrow">已具备 · Lv3+</p>
              {strengths.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {strengths.map((skill) => (
                    <span key={skill.id} className="ws-skill">
                      <span className="font-semibold">{skill.displayName}</span>
                      <span className="text-muted-foreground">Lv{skill.level} · {skill.categoryLabel}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">还没有 Lv3 以上技能，先把真实在用的技术确认等级。</p>
              )}
            </div>

            <div className="mt-6 border-t border-border pt-4">
              <p className="ws-eyebrow">技能等级分布</p>
              <div className="mt-3 flex flex-col gap-1.5">
                {distribution.map((item) => (
                  <div key={item.level} className="flex items-center gap-2">
                    <span className="w-14 shrink-0 text-[10px] text-muted-foreground">{skillLevelLabel(item.level)}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full bg-primary/70"
                        style={{ width: `${Math.max(item.count > 0 ? 6 : 0, (item.count / maxDistribution) * 100)}%` }}
                      />
                    </span>
                    <span className="w-4 shrink-0 text-right font-mono text-[10px] tabular-nums text-muted-foreground">{item.count}</span>
                  </div>
                ))}
              </div>
            </div>

            {allGaps.length > 0 ? (
              <div className="mt-6 border-t border-border pt-4">
                <EnrollGapsButton gaps={allGaps} label="全部缺口加入今日计划" className="w-full" size="default" />
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <section className="ws-panel">
        <div className="p-6 sm:p-7">
          <div className="mb-4 flex items-end justify-between gap-4 border-b border-border pb-3">
            <div className="flex items-baseline gap-3">
              <span className="ws-index text-[11px]">04</span>
              <h2 className="ws-display text-[1.45rem] leading-none">模块化学习路径</h2>
            </div>
            <span className="ws-eyebrow">{planLoading ? "CALCULATING…" : `${modules.length} MODULES`}</span>
          </div>

          {planLoading ? (
            <div className="grid gap-4 md:grid-cols-2">
              {[0, 1].map((index) => (
                <div key={index} className="h-[200px] animate-pulse rounded-2xl border border-border bg-muted/40" />
              ))}
            </div>
          ) : planError ? (
            <div className="flex flex-col items-start gap-3 py-6">
              <p className="text-sm text-muted-foreground">{planError}</p>
              {selectedJobId ? (
                <Button type="button" size="sm" variant="secondary" onClick={() => void loadPlan(selectedJobId)}>
                  重新生成
                </Button>
              ) : null}
            </div>
          ) : modules.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2">
              {modules.map((module, index) => (
                <div key={module.key} className="flex min-w-0 flex-col rounded-2xl border border-border bg-background p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="ws-index mt-0.5 text-[10px]">{String(index + 1).padStart(2, "0")}</span>
                      <div>
                        <h3 className="text-sm font-semibold leading-snug">{module.title}</h3>
                        <p className="mt-1 text-[11px] text-muted-foreground">{formatHours(module.hours)} · {module.skills.length} 项技能</p>
                      </div>
                    </div>
                    <Badge variant="muted">模块 {index + 1}</Badge>
                  </div>

                  <ul className="mt-4 flex-1 divide-y divide-border border-y border-border">
                    {module.skills.map((skill) => (
                      <li key={skill.key} className="flex items-center gap-3 py-2.5">
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-[13px] font-medium">{skill.displayName}</span>
                            <LevelDots level={skill.currentLevel} />
                          </span>
                          <span className="mt-0.5 block truncate text-[10.5px] text-muted-foreground">
                            {skill.topicTitle ?? "待补充学习内容"} · {formatHours(skill.hours)}
                          </span>
                        </span>
                        <EnrollGapsButton
                          gaps={[{ skill: skill.skill, topicId: skill.raw.topicId ?? null, hours: skill.hours ?? 4 }]}
                          label="加入"
                          doneLabel="已加入"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-[11px]"
                        />
                      </li>
                    ))}
                  </ul>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[10.5px] text-muted-foreground">
                      {module.skills.every((skill) => skill.currentLevel !== null && skill.currentLevel >= 3)
                        ? "该模块已基本覆盖"
                        : `预计 ${formatHours(module.hours)}`}
                    </span>
                    <EnrollGapsButton
                      gaps={module.skills.map((skill) => ({
                        skill: skill.skill,
                        topicId: skill.raw.topicId ?? null,
                        hours: skill.hours ?? 4,
                      }))}
                      label="整模块加入"
                      doneLabel="整模块已加入"
                      size="sm"
                      variant="secondary"
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-start gap-3 py-6">
              <p className="ws-display text-[1.4rem]">这个岗位的核心技能已经覆盖</p>
              <p className="text-sm text-muted-foreground">去就业雷达寻找更高匹配或更高薪资的岗位，或把已有能力整理成作品与面试素材。</p>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" variant="secondary">
                  <Link href="/career/radar">继续看岗位</Link>
                </Button>
                <Button asChild size="sm" variant="ghost">
                  <Link href="/career/resume">整理简历</Link>
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-2">
        <div className="ws-panel">
          <div className="p-6 sm:p-7">
            <div className="mb-4 flex items-end justify-between gap-4 border-b border-border pb-3">
              <div className="flex items-baseline gap-3">
                <span className="ws-index text-[11px]">05</span>
                <h2 className="ws-display text-[1.45rem] leading-none">其他岗位候选</h2>
              </div>
              <Briefcase className="size-4 text-muted-foreground" />
            </div>
            {jobs.length > 1 ? (
              <ul className="divide-y divide-border">
                {jobs.filter((job) => job.jobId !== selectedJobId).slice(0, 4).map((job) => (
                  <li key={job.jobId}>
                    <button
                      type="button"
                      onClick={() => selectJob(job.jobId)}
                      className="group flex w-full items-center gap-3 py-3 text-left"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{job.title}</span>
                        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                          {job.company || "未知企业"} · {job.city || "城市不限"} · 缺口 {job.missingSkills.length > 0 ? `${job.missingSkills.length} 项` : "无明确缺口"}
                        </span>
                      </span>
                      <span className="ws-number shrink-0 text-[1.1rem]">{job.overall}%</span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">当前没有更多候选岗位。</p>
            )}
          </div>
        </div>

        <div className="ws-panel">
          <div className="p-6 sm:p-7">
            <div className="mb-4 flex items-end justify-between gap-4 border-b border-border pb-3">
              <div className="flex items-baseline gap-3">
                <span className="ws-index text-[11px]">06</span>
                <h2 className="ws-display text-[1.45rem] leading-none">市场正在要什么</h2>
              </div>
              <Target className="size-4 text-muted-foreground" />
            </div>
            {(market.gaps?.length ?? 0) > 0 ? (
              <ul className="divide-y divide-border">
                {market.gaps?.slice(0, 5).map((gap, index) => (
                  <li key={gap.skill} className="flex items-center gap-3 py-3">
                    <span className="ws-index w-6 shrink-0 text-[10px]">{String(index + 1).padStart(2, "0")}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{formatSkillName(gap.skill)}</span>
                      <span className="text-[11px] text-muted-foreground">{gap.jobCount} 个岗位要求 · {gap.topicTitle ?? "待补充课程"}</span>
                    </span>
                    <Badge variant="muted">{formatHours(gap.estimateHours)}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">市场缺口数据还不够，先去就业雷达同步岗位。</p>
            )}
          </div>
        </div>
      </section>

      <footer className="flex flex-col gap-1 border-t border-border pt-4 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <span className="flex items-center gap-1.5"><Sparkles className="size-3.5" /> 岗位匹配与学习计划来自同一套规则引擎，与移动端数据互通。</span>
        <span className="font-mono uppercase tracking-[0.12em]">CAREER · WEB VIEW</span>
      </footer>
    </div>
  );
}
