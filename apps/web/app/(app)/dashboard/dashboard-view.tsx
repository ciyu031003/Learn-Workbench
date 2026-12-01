"use client";

/**
 * 成长驾驶舱（Web 专属）。
 *
 * 移动端回答“现在做什么”；Web 首页回答“我走到哪了、差在哪、下一步补什么”。
 * 所有数据来自真实接口聚合（lib/insights.ts），没有演示数据。
 */

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CareerReadiness, DashboardSummary } from "@learn-workbench/shared/schemas";
import { taskTypeLabels } from "@learn-workbench/shared/labels";
import { formatDateCN, todayISO } from "@learn-workbench/shared/dates";
import { todayISOInZone } from "@learn-workbench/shared/domains";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Celebration } from "@/components/celebration";
import { CapabilityRadar } from "@/components/insights/radar-chart";
import { PulseBars } from "@/components/insights/pulse-bars";
import { EnrollGapsButton } from "@/components/insights/enroll-gaps-button";
import { useDomainStore } from "@/store/domain-store";
import { useToastStore } from "@/store/toast-store";
import { cn } from "@/lib/utils";
import { formatHours, formatWeeks, rankGapSkills, taskCompletionPercent, type GrowthInsight } from "@/lib/insight-model";
import { formatSkillName, formatTaskTitle } from "@/lib/skill-labels";
import { computeFocusStreak } from "@/lib/insight-model";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarCheck,
  Check,
  Play,
  Plus,
  Target,
} from "lucide-react";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 6) return "夜深了";
  if (hour < 11) return "早上好";
  if (hour < 14) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

function ScoreDonut({ value, label }: { value: number; label: string }) {
  const safe = Math.max(0, Math.min(100, Math.round(value)));
  const radius = 54;
  const length = 2 * Math.PI * radius;
  return (
    <div className="relative h-[136px] w-[136px] shrink-0">
      <svg viewBox="0 0 136 136" className="h-full w-full -rotate-90" role="img" aria-label={`${label} ${safe}%`}>
        <circle cx="68" cy="68" r={radius} fill="none" stroke="var(--color-border)" strokeWidth="7" />
        <circle
          cx="68"
          cy="68"
          r={radius}
          fill="none"
          stroke="var(--color-primary)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - safe / 100)}
          style={{ transition: "stroke-dashoffset .8s cubic-bezier(.22,1,.36,1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="ws-number text-[2.15rem] leading-none">{safe}%</span>
        <span className="mt-1 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">{label}</span>
      </div>
    </div>
  );
}

function SectionHead({
  index,
  title,
  aside,
}: {
  index: string;
  title: string;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4 border-b border-border pb-3">
      <div className="flex items-baseline gap-3">
        <span className="ws-index text-[11px]">{index}</span>
        <h2 className="ws-display text-[1.45rem] leading-none tracking-[-0.015em]">{title}</h2>
      </div>
      {aside ? <div className="shrink-0">{aside}</div> : null}
    </div>
  );
}

function Metric({
  label,
  value,
  suffix,
  note,
  tone,
  children,
}: {
  label: string;
  value: string;
  suffix?: string;
  note: string;
  tone?: "up" | "down" | "flat";
  children?: ReactNode;
}) {
  return (
    <div className="ws-metric">
      <p className="ws-eyebrow">{label}</p>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="ws-number text-[2.2rem] leading-none">{value}</span>
        {suffix ? <span className="text-sm text-muted-foreground">{suffix}</span> : null}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <span
          className={cn(
            "font-mono text-[10px] uppercase tracking-[0.08em]",
            tone === "up" ? "text-success" : tone === "down" ? "text-danger" : "text-muted-foreground"
          )}
        >
          {note}
        </span>
        {children}
      </div>
    </div>
  );
}

export interface DashboardViewProps {
  initialSummary: DashboardSummary;
  initialReadiness: CareerReadiness;
  initialInsights: GrowthInsight | null;
}

export function DashboardView({ initialSummary, initialReadiness, initialInsights }: DashboardViewProps) {
  const router = useRouter();
  const [data, setData] = useState<DashboardSummary>(initialSummary);
  const [insights, setInsights] = useState<GrowthInsight | null>(initialInsights);
  const [mounted, setMounted] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickAdding, setQuickAdding] = useState(false);
  const [celebrating, setCelebrating] = useState<"sparkle" | "confetti" | null>(null);
  const domain = useDomainStore((state) => state.current);
  const pushToast = useToastStore((state) => state.push);

  const refresh = useCallback(() => router.refresh(), [router]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setData(initialSummary), [initialSummary]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setInsights(initialInsights), [initialInsights]);

  const tasks = data.todayTasks ?? [];
  const todayDone = tasks.filter((task) => task.done).length;
  const currentTask = tasks.filter((task) => !task.done).sort((a, b) => a.sortOrder - b.sortOrder)[0] ?? null;
  const readiness = insights?.readiness ?? initialReadiness;
  const focus = insights?.focus;
  const exam = insights?.learning.exam408;
  const plan = insights?.career.plan ?? null;
  const topJob = insights?.career.topJobs[0] ?? null;
  const rankedGaps = rankGapSkills(plan, 4);
  const completion = focus ? taskCompletionPercent(focus) : null;
  const weekMinutes = Math.max(0, Number(focus?.weekMinutes ?? data.totalFocusMinutes ?? 0));
  const weekValue = weekMinutes >= 60 ? (weekMinutes / 60).toFixed(1) : String(Math.round(weekMinutes));
  const weekUnit = weekMinutes >= 60 ? "小时" : "分钟";
  const delta = focus?.deltaPercent;
  const focusStreak = insights ? computeFocusStreak(insights.pulse) : 0;
  const radarPoints = readiness.dimensions.map((dimension) => ({
    key: dimension.key,
    label: dimension.label,
    value: dimension.score,
    detail: dimension.detail,
  }));

  const checkin = async () => {
    await fetch("/api/checkin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
    pushToast("今日已打卡", "success");
    setCelebrating("sparkle");
    refresh();
  };

  const toggleTask = async (id: number, done: boolean) => {
    await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, done }),
    });
    const next = tasks.map((task) => (task.id === id ? { ...task, done } : task));
    setData((prev) => ({ ...prev, todayTasks: next }) as DashboardSummary);
    if (done) {
      const allDone = next.length > 0 && next.every((task) => task.done);
      pushToast(allDone ? "今日任务全部完成" : "任务完成，继续保持", "success");
      setCelebrating(allDone ? "confetti" : "sparkle");
    }
    refresh();
  };

  const addQuickTask = async () => {
    const title = quickTitle.trim();
    if (!title || quickAdding) return;
    setQuickAdding(true);
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskDate: todayISO(),
          title,
          taskType: "study",
          phaseId: null,
          career: domain?.careerKey ?? "ict",
        }),
      });
      if (!response.ok) throw new Error("添加失败");
      setQuickTitle("");
      pushToast(`已添加「${title}」`, "success");
      refresh();
    } catch {
      pushToast("任务没有加上，请稍后再试", "error");
    } finally {
      setQuickAdding(false);
    }
  };

  const today = mounted ? todayISOInZone() : "";
  const dateLabel = mounted ? formatDateCN(today) : "今天";

  return (
    <div className="ws-page page-enter">
      <section className="ws-masthead">
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="ws-eyebrow">GROWTH COCKPIT</span>
              <span className="h-px w-8 bg-border" aria-hidden />
              <span className="ws-eyebrow text-muted-foreground">{dateLabel}</span>
              {domain ? (
                <Link
                  href="/roadmap"
                  className="group inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  {domain.name}
                  <ArrowUpRight className="size-3 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </Link>
              ) : null}
            </div>
            <h1 className="ws-display mt-5 max-w-[18ch] text-[2.6rem] leading-[1.04] tracking-[-0.03em] sm:text-[3.4rem] xl:text-[3.9rem]">
              {insights?.diagnosis.headline ?? (mounted ? `${greeting()}，把成长读成一张图。` : "把成长读成一张图。")}
            </h1>
            <p className="mt-4 max-w-[62ch] text-[0.95rem] leading-7 text-muted-foreground">
              {insights?.diagnosis.detail ??
                "这里汇总你的学习投入、复习负荷、技能画像与岗位差距。先看数据，再决定今天最重要的一件事。"}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <Button asChild size="sm">
                <Link href="/insights/learning">
                  <BookOpen className="size-4" /> 学习洞察
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/career">
                  <Target className="size-4" /> 岗位诊断
                </Link>
              </Button>
              <button
                type="button"
                onClick={checkin}
                className="press-scale inline-flex h-8 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <CalendarCheck className="size-3.5" /> 今日打卡
              </button>
            </div>
          </div>

          <div className="flex items-center gap-5 xl:justify-end">
            <div className="hidden text-right sm:block">
              <p className="ws-eyebrow">TARGET ROLE</p>
              <p className="mt-2 max-w-[12rem] truncate text-sm font-semibold">{insights?.career.targetRole ?? readiness.targetRole}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {insights?.career.matchedJobs ?? readiness.matchedJobs} 个在招岗位可匹配
              </p>
            </div>
            <ScoreDonut value={readiness.overall} label="READINESS" />
          </div>
        </div>

        <div className="ws-metric-row mt-8">
          <Metric
            label="本周学习投入"
            value={weekValue}
            suffix={weekUnit}
            note={
              delta === null || delta === undefined
                ? "暂无上周对比"
                : `${delta >= 0 ? "+" : ""}${delta}% vs 上周`
            }
            tone={delta === null || delta === undefined ? "flat" : delta >= 0 ? "up" : "down"}
          />
          <Metric
            label="本周任务"
            value={`${focus?.weekTasksDone ?? todayDone}/${focus?.weekTasksTotal ?? tasks.length}`}
            suffix="项"
            note={completion === null ? "本周还没有任务" : `完成率 ${completion}%`}
            tone={completion !== null && completion >= 60 ? "up" : "flat"}
          />
          <Metric
            label="连续学习"
            value={String(focusStreak)}
            suffix="天"
            note={focusStreak > 0 ? "连续有专注记录" : "今天开始第一天"}
            tone={focusStreak > 0 ? "up" : "flat"}
          />
          <Metric
            label="职业准备度"
            value={String(readiness.overall)}
            suffix="%"
            note={`${readiness.dimensions.length} 个维度`}
            tone="flat"
          />
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-12">
        <div className="ws-panel xl:col-span-7">
          <div className="p-6 sm:p-7">
            <SectionHead
              index="01"
              title="今日焦点"
              aside={
                <Link href="/tasks" className="group inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
                  今日任务 <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
              }
            />
            {currentTask ? (
              <div>
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
                  </span>
                  <span className="ws-eyebrow text-accent-strong">正在推进</span>
                  <Badge variant="muted" className="ms-auto">
                    {taskTypeLabels[currentTask.taskType] ?? "学习"}
                  </Badge>
                </div>
                <h3 className="ws-display mt-4 text-[1.9rem] leading-[1.15] tracking-[-0.02em] sm:text-[2.25rem]">
                  {formatTaskTitle(currentTask.title)}
                </h3>
                <p className="mt-3 text-sm text-muted-foreground">
                  今日已完成 {todayDone}/{tasks.length} 项。先拿下这一项，再决定下一项。
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-2.5">
                  <Button asChild size="default">
                    <Link href="/tasks?focus=1">
                      <Play className="size-4" /> 开始 25 分钟专注
                    </Link>
                  </Button>
                  <Button type="button" variant="outline" size="default" onClick={() => void toggleTask(currentTask.id, true)}>
                    <Check className="size-4" /> 标记完成
                  </Button>
                </div>
              </div>
            ) : (
              <div className="py-6">
                <p className="ws-display text-[1.6rem] leading-tight">
                  {tasks.length > 0 ? "今天的任务已经清空。" : "今天还没有安排任务。"}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {tasks.length > 0 ? "把时间留给复习或岗位缺口，别让节奏断掉。" : "从一个 25 分钟能完成的小目标开始。"}
                </p>
                <Button asChild variant="secondary" size="sm" className="mt-5">
                  <Link href="/career">
                    从岗位缺口生成任务 <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
            )}

            <form
              className="mt-6 flex items-center gap-2 border-t border-border pt-4"
              onSubmit={(event) => {
                event.preventDefault();
                void addQuickTask();
              }}
            >
              <Plus className="size-4 shrink-0 text-muted-foreground" />
              <Input
                value={quickTitle}
                onChange={(event) => setQuickTitle(event.target.value)}
                placeholder="快速添加一个今日任务，回车创建"
                aria-label="快速添加今日任务"
                className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
              />
              <Button type="submit" size="sm" variant="ghost" disabled={!quickTitle.trim() || quickAdding}>
                {quickAdding ? "添加中…" : "添加"}
              </Button>
            </form>
          </div>
        </div>

        <div className="ws-panel xl:col-span-5">
          <div className="p-6 sm:p-7">
            <SectionHead index="02" title="今天先做这三件事" />
            <ol className="divide-y divide-border">
              {(insights?.nextActions ?? []).slice(0, 3).map((action, index) => (
                <li key={action.key} className="py-4 first:pt-1 last:pb-1">
                  <Link href={action.href} className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
                    <span className="ws-index pt-0.5 text-[10px]">{String(index + 1).padStart(2, "0")}</span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold leading-snug text-foreground">{action.title}</span>
                      <span className="mt-1 block text-xs leading-5 text-muted-foreground">{action.detail}</span>
                    </span>
                    <ArrowUpRight className="mt-0.5 size-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ))}
              {!insights?.nextActions.length ? (
                <li className="py-8 text-sm text-muted-foreground">暂时没有需要立刻处理的事项。</li>
              ) : null}
            </ol>
          </div>
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-12">
        <div className="ws-panel xl:col-span-7">
          <div className="p-6 sm:p-7">
            <SectionHead
              index="03"
              title="学习节奏"
              aside={<span className="ws-eyebrow">LAST 28 DAYS</span>}
            />
            <PulseBars days={insights?.pulse ?? []} height={132} />
            <div className="mt-6 grid grid-cols-3 divide-x divide-border border-y border-border">
              <div className="py-4 pe-4">
                <p className="ws-eyebrow">活跃天数</p>
                <p className="ws-number mt-2 text-[1.55rem] leading-none">
                  {focus?.activeDays ?? 0}
                  <span className="ms-1 text-xs text-muted-foreground">/ 7</span>
                </p>
              </div>
              <div className="px-4 py-4">
                <p className="ws-eyebrow">到期复习</p>
                <p className="ws-number mt-2 text-[1.55rem] leading-none">{insights?.learning.dueReviews ?? 0}</p>
              </div>
              <div className="ps-4 py-4">
                <p className="ws-eyebrow">408 正确率</p>
                <p className="ws-number mt-2 text-[1.55rem] leading-none">
                  {exam?.accuracy === null || exam?.accuracy === undefined ? "—" : `${exam.accuracy}%`}
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {(insights?.learning.weakTopics ?? []).slice(0, 3).map((topic) => (
                <span key={`${topic.title}-${topic.dueCount}`} className="ws-chip">
                  {topic.title}
                  {topic.dueCount > 0 ? <b className="ms-1 font-semibold text-accent-strong">{topic.dueCount}</b> : null}
                </span>
              ))}
              {exam ? (
                <span className="ws-chip">
                  408 到期 <b className="ms-1 font-semibold text-accent-strong">{exam.dueCount}</b>
                  {exam.newCount > 0 ? <span className="ms-1 text-muted-foreground">· 新卡 {exam.newCount}</span> : null}
                </span>
              ) : null}
              {(insights?.learning.weakTopics.length ?? 0) === 0 && !exam ? (
                <span className="text-xs text-muted-foreground">复习与 408 还没有形成可分析的数据。</span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="ws-panel xl:col-span-5">
          <div className="p-6 sm:p-7">
            <SectionHead
              index="04"
              title="能力地形"
              aside={
                <Link href="/career/radar" className="ws-eyebrow hover:text-foreground">
                  就业雷达
                </Link>
              }
            />
            {radarPoints.length >= 3 ? (
              <div className="flex flex-col items-center">
                <CapabilityRadar points={radarPoints} />
                <div className="mt-2 w-full divide-y divide-border border-t border-border">
                  {readiness.dimensions.map((dimension) => (
                    <div key={dimension.key} className="flex items-center gap-3 py-2.5">
                      <span className="w-10 shrink-0 text-xs text-muted-foreground">{dimension.label}</span>
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                        <span className="block h-full rounded-full bg-primary/75" style={{ width: `${Math.max(2, dimension.score)}%` }} />
                      </span>
                      <span className="w-9 shrink-0 text-right font-mono text-[11px] tabular-nums text-muted-foreground">
                        {dimension.score}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="py-10 text-sm text-muted-foreground">完善技能、项目、简历与面试记录后，这里会生成四维能力雷达。</p>
            )}
          </div>
        </div>
      </section>

      <section className="ws-panel">
        <div className="p-6 sm:p-7">
          <SectionHead
            index="05"
            title="岗位差距"
            aside={
              <Link href="/career" className="group inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
                完整诊断 <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>
            }
          />
          {topJob ? (
            <div className="grid gap-8 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)_minmax(220px,0.7fr)]">
              <div>
                <p className="ws-eyebrow">BEST MATCH</p>
                <h3 className="ws-display mt-2 text-[1.75rem] leading-tight">{topJob.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {topJob.company} · {topJob.city}
                </p>
                <div className="mt-5 flex items-end gap-2">
                  <span className="ws-number text-[3.4rem] leading-none">{plan?.match ?? topJob.overall}%</span>
                  <span className="pb-1 text-xs text-muted-foreground">岗位匹配</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {topJob.matchedSkills.length > 0 ? (
                    topJob.matchedSkills.map((skill) => (
                      <span key={skill} className="ws-chip ws-chip-success">
                        <Check className="me-1 size-3" /> {skill}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">该岗位还没有匹配到你的优势技能</span>
                  )}
                </div>
              </div>

              <div>
                <p className="ws-eyebrow">GAP MODULES</p>
                {rankedGaps.length > 0 ? (
                  <ul className="mt-3 divide-y divide-border border-y border-border">
                    {rankedGaps.map((gap) => (
                      <li key={`${gap.skill}-${gap.topicId ?? "x"}`} className="flex items-center gap-3 py-3">
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border font-mono text-[9px] text-muted-foreground">
                          +
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{formatSkillName(gap.skill)}</span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {gap.topicTitle ?? "待补充学习内容"} · {formatHours(gap.estimateHours)}
                          </span>
                        </span>
                        {gap.phaseTitle ? <span className="hidden shrink-0 text-[10px] text-muted-foreground xl:block">{gap.phaseTitle}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 text-sm text-muted-foreground">
                    {plan ? "该岗位要求的核心技能已经在你的画像里。" : "完善技能画像后，这里会按路线图阶段拆出学习模块。"}
                  </p>
                )}
              </div>

              <div className="flex flex-col justify-between gap-4 border-t border-border pt-4 xl:border-s xl:border-t-0 xl:ps-6 xl:pt-0">
                <div>
                  <p className="ws-eyebrow">ESTIMATED</p>
                  <p className="ws-display mt-2 text-[2rem] leading-none">{formatHours(plan?.totalHours ?? 0)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{formatWeeks(plan?.estimatedWeeks ?? 0)} · 按每周 10h 估算</p>
                </div>
                <div className="flex flex-col gap-2">
                  <EnrollGapsButton
                    gaps={rankedGaps.map((gap) => ({
                      skill: gap.skill,
                      topicId: gap.topicId ?? null,
                      hours: gap.estimateHours ?? 4,
                    }))}
                    label="把首要缺口加入今日计划"
                    size="default"
                  />
                  <Button asChild variant="ghost" size="sm">
                    <Link href="/career">查看分阶段学习路径</Link>
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div>
                <p className="ws-display text-[1.5rem]">还没有目标岗位的匹配数据</p>
                <p className="mt-1 text-sm text-muted-foreground">先补齐技能画像与求职目标，系统才能拆出岗位学习模块。</p>
              </div>
              <Button asChild variant="secondary" size="sm">
                <Link href="/career/skills">完善技能画像</Link>
              </Button>
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-2">
        <div className="ws-panel">
          <div className="p-6 sm:p-7">
            <SectionHead
              index="06"
              title="你已经具备的优势"
              aside={<Link href="/career/skills" className="ws-eyebrow hover:text-foreground">技能树</Link>}
            />
            {(insights?.skills.strengths.length ?? 0) > 0 ? (
              <div className="flex flex-wrap gap-2">
                {insights?.skills.strengths.map((skill) => (
                  <span key={skill.id} className="ws-skill">
                    <span className="font-semibold">{skill.displayName}</span>
                    <span className="text-muted-foreground">Lv{skill.level} · {skill.categoryLabel}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="py-4 text-sm text-muted-foreground">
                还没有 Lv3 以上的技能。先把已经在用的技术确认等级，优势会被自动识别。
              </p>
            )}
          </div>
        </div>

        <div className="ws-panel">
          <div className="p-6 sm:p-7">
            <SectionHead
              index="07"
              title="市场正在要什么"
              aside={<span className="ws-eyebrow">{insights?.market.totalJobs ?? 0} JOBS</span>}
            />
            {(insights?.market.gaps.length ?? 0) > 0 ? (
              <ul className="divide-y divide-border">
                {insights?.market.gaps.slice(0, 4).map((gap, index) => (
                  <li key={gap.skill} className="flex items-center gap-3 py-3">
                    <span className="ws-index w-6 shrink-0 text-[10px]">{String(index + 1).padStart(2, "0")}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{gap.displayName}</span>
                      <span className="text-xs text-muted-foreground">{gap.categoryLabel} · {gap.jobCount} 个岗位要求</span>
                    </span>
                    <Badge variant="muted">{formatHours(gap.estimateHours)}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-4 text-sm text-muted-foreground">市场缺口数据还不够，先去就业雷达同步岗位。</p>
            )}
          </div>
        </div>
      </section>

      <footer className="flex flex-col gap-1 border-t border-border pt-4 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <span>数据来自你的真实记录，生成于 {insights ? new Date(insights.generatedAt).toLocaleString("zh-CN", { hour12: false }) : "刚刚"}。</span>
        <span className="font-mono uppercase tracking-[0.12em]">LOCAL-FIRST · WEB VIEW</span>
      </footer>

      {celebrating ? (
        <Celebration
          kind={celebrating}
          message={celebrating === "confetti" ? "今日任务全部完成！" : "任务完成"}
          onDone={() => setCelebrating(null)}
        />
      ) : null}
    </div>
  );
}
