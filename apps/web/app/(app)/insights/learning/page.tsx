import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ArrowUpRight, BookOpen, CalendarDays, Flame, Target, Timer } from "lucide-react";
import { currentUserId } from "@/lib/session";
import { learningProgress } from "@/lib/learning";
import { loadLearningInsights } from "@/lib/insights";
import { buildLearningAdvice, computeFocusStreak, formatDuration } from "@/lib/insight-model";
import { PulseBars } from "@/components/insights/pulse-bars";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

function MoziDonut({ value, label }: { value: number; label: string }) {
  const safe = Math.max(0, Math.min(100, Math.round(value)));
  const radius = 48;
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
          stroke="var(--ws-sage)"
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

export default async function LearningInsightsPage() {
  const userId = await currentUserId();
  if (!userId) redirect("/login");

  const [learning, progress] = await Promise.all([
    loadLearningInsights(userId, { pulseDays: 28 }),
    learningProgress(userId).catch(() => null),
  ]);

  const exam = learning.exam408;
  const completion =
    learning.focus.weekTasksTotal > 0
      ? Math.round((learning.focus.weekTasksDone / learning.focus.weekTasksTotal) * 100)
      : null;
  const examMastery = exam && exam.totalCards > 0 ? Math.round((exam.masteredCount / exam.totalCards) * 100) : null;
  const focusStreak = computeFocusStreak(learning.pulse);
  const advice = buildLearningAdvice({
    dueReviews: learning.dueReviews,
    examAccuracy: exam?.accuracy ?? null,
    activeDays: learning.focus.activeDays,
    mastery: progress?.mastery ?? 0,
    totalReviews: learning.totalReviews,
    todayMinutes: learning.focus.todayMinutes,
    weekTasksTotal: learning.focus.weekTasksTotal,
    weekTasksDone: learning.focus.weekTasksDone,
  });

  return (
    <article className="ws-page page-enter">
      <header className="ws-masthead">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="ws-eyebrow">LEARNING ANALYTICS</span>
          <span className="h-px w-8 bg-border" aria-hidden />
          <span className="ws-eyebrow text-muted-foreground">近 28 天</span>
        </div>
        <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
          <div>
            <h1 className="ws-display max-w-[16ch] text-[2.5rem] leading-[1.04] tracking-[-0.03em] sm:text-[3.2rem]">
              把学习投入，读成可调整的节奏。
            </h1>
            <p className="mt-4 max-w-[62ch] text-[0.95rem] leading-7 text-muted-foreground">
              不只统计“学了多久”，还要看清记忆负荷、正确率与任务完成之间的偏差。数据只用于帮你决定下一步，不用于制造焦虑。
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <Button asChild size="sm">
                <Link href="/tasks">
                  <Timer className="size-4" /> 开始专注
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/learn/408">
                  <BookOpen className="size-4" /> 408 冲刺
                </Link>
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-5">
            <div className="text-right">
              <p className="ws-eyebrow">PRACTICE MASTERY</p>
              <p className="mt-2 text-sm font-semibold">{progress ? `${progress.attempted} 题已练习` : "还没有作答记录"}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {progress ? `答对 ${progress.correct} · 待复习 ${learning.dueReviews}` : "先从一套小练习开始"}
              </p>
              <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground/80">近 5 次作答的加权正确率</p>
            </div>
            <MoziDonut value={progress?.mastery ?? 0} label="练习掌握" />
          </div>
        </div>

        <div className="ws-metric-row mt-8">
          <div className="ws-metric">
            <p className="ws-eyebrow">近 7 天投入</p>
            <p className="ws-number mt-3 text-[2.1rem] leading-none">{formatDuration(learning.focus.weekMinutes)}</p>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
              {learning.focus.activeDays} 天有记录
            </p>
          </div>
          <div className="ws-metric">
            <p className="ws-eyebrow">任务完成率</p>
            <p className="ws-number mt-3 text-[2.1rem] leading-none">{completion === null ? "—" : `${completion}%`}</p>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
              {learning.focus.weekTasksDone}/{learning.focus.weekTasksTotal} 项
            </p>
          </div>
          <div className="ws-metric">
            <p className="ws-eyebrow">到期复习</p>
            <p className="ws-number mt-3 text-[2.1rem] leading-none">{learning.dueReviews}</p>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
              共 {learning.totalReviews} 张复习卡
            </p>
          </div>
          <div className="ws-metric">
            <p className="ws-eyebrow">408 掌握率</p>
            <p className="ws-number mt-3 text-[2.1rem] leading-none">{examMastery === null ? "—" : `${examMastery}%`}</p>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
              {exam ? `${exam.masteredCount}/${exam.totalCards} 张` : "暂无 408 数据"}
            </p>
          </div>
        </div>
      </header>

      <section className="grid gap-5 xl:grid-cols-12">
        <div className="ws-panel xl:col-span-8">
          <div className="p-6 sm:p-7">
            <div className="mb-4 flex items-end justify-between gap-4 border-b border-border pb-3">
              <div className="flex items-baseline gap-3">
                <span className="ws-index text-[11px]">01</span>
                <h2 className="ws-display text-[1.45rem] leading-none">学习节奏</h2>
              </div>
              <span className="ws-eyebrow">28 DAYS · FOCUS MINUTES</span>
            </div>
            <PulseBars days={learning.pulse} height={176} />
            <div className="mt-6 grid grid-cols-2 gap-4 border-t border-border pt-4 sm:grid-cols-4">
              <div>
                <p className="ws-eyebrow">本周</p>
                <p className="ws-number mt-1.5 text-[1.3rem]">{formatDuration(learning.focus.weekMinutes)}</p>
              </div>
              <div>
                <p className="ws-eyebrow">上周</p>
                <p className="ws-number mt-1.5 text-[1.3rem]">{formatDuration(learning.focus.previousWeekMinutes)}</p>
              </div>
              <div>
                <p className="ws-eyebrow">最佳一天</p>
                <p className="ws-number mt-1.5 text-[1.3rem]">
                  {learning.focus.bestDay ? formatDuration(learning.focus.bestDay.focusMinutes) : "—"}
                </p>
              </div>
              <div>
                <p className="ws-eyebrow">今日</p>
                <p className="ws-number mt-1.5 text-[1.3rem]">{formatDuration(learning.focus.todayMinutes)}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="ws-panel xl:col-span-4">
          <div className="p-6 sm:p-7">
            <div className="mb-4 flex items-end justify-between gap-4 border-b border-border pb-3">
              <div className="flex items-baseline gap-3">
                <span className="ws-index text-[11px]">02</span>
                <h2 className="ws-display text-[1.45rem] leading-none">下一步</h2>
              </div>
            </div>
            <ol className="divide-y divide-border">
              {advice.map((item, index) => (
                <li key={item.key} className="py-4 first:pt-1 last:pb-1">
                  <div className="flex items-start gap-3">
                    <span className="ws-index pt-0.5 text-[10px]">{String(index + 1).padStart(2, "0")}</span>
                    <div>
                      <p className="text-sm font-semibold leading-snug">{item.title}</p>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.detail}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-12">
        <div className="ws-panel xl:col-span-7">
          <div className="p-6 sm:p-7">
            <div className="mb-4 flex items-end justify-between gap-4 border-b border-border pb-3">
              <div className="flex items-baseline gap-3">
                <span className="ws-index text-[11px]">03</span>
                <h2 className="ws-display text-[1.45rem] leading-none">408 分科表现</h2>
              </div>
              <Link href="/learn/408" className="group inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
                进入专区 <ArrowUpRight className="size-3.5" />
              </Link>
            </div>
            {exam && exam.subjects.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="py-2 pe-3 font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">科目</th>
                      <th className="px-3 py-2 font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">今日</th>
                      <th className="px-3 py-2 font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">正确率</th>
                      <th className="px-3 py-2 font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">到期</th>
                      <th className="ps-3 py-2 font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">掌握</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exam.subjects.map((subject) => {
                      const subjectMastery = subject.cards > 0 ? Math.round((subject.masteredCount / subject.cards) * 100) : 0;
                      return (
                        <tr key={subject.title} className="border-b border-border/70 last:border-0">
                          <td className="py-3 pe-3 text-sm font-medium">{subject.title}</td>
                          <td className="px-3 py-3 text-sm tabular-nums">{subject.doneToday}</td>
                          <td className="px-3 py-3 text-sm tabular-nums">
                            {subject.accuracy === null ? "—" : `${subject.accuracy}%`}
                          </td>
                          <td className="px-3 py-3">
                            {subject.dueCount > 0 ? <Badge variant="accent">{subject.dueCount}</Badge> : <span className="text-xs text-muted-foreground">0</span>}
                          </td>
                          <td className="ps-3 py-3">
                            <div className="flex items-center gap-2">
                              <span className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                                <span className="block h-full rounded-full bg-[var(--ws-sage)]" style={{ width: `${Math.max(2, subjectMastery)}%` }} />
                              </span>
                              <span className="font-mono text-[10px] tabular-nums text-muted-foreground">{subjectMastery}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex flex-col items-start gap-3 py-6">
                <p className="text-sm text-muted-foreground">还没有 408 刷卡记录。先完成 10 张速记卡，就能看到分科正确率。</p>
                <Button asChild size="sm" variant="secondary">
                  <Link href="/learn/408">去 408 专区</Link>
                </Button>
              </div>
            )}
          </div>
        </div>

        <div className="ws-panel xl:col-span-5">
          <div className="p-6 sm:p-7">
            <div className="mb-4 flex items-end justify-between gap-4 border-b border-border pb-3">
              <div className="flex items-baseline gap-3">
                <span className="ws-index text-[11px]">04</span>
                <h2 className="ws-display text-[1.45rem] leading-none">复习负荷</h2>
              </div>
              <span className="ws-eyebrow">{learning.dueReviews} DUE</span>
            </div>
            {learning.weakTopics.length > 0 ? (
              <ul className="divide-y divide-border">
                {learning.weakTopics.map((topic) => (
                  <li key={`${topic.title}-${topic.dueCount}`} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{topic.title}</span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        到期 {topic.dueCount} · 答错 {topic.wrongCount}
                      </span>
                    </span>
                    {topic.dueCount > 0 ? <Badge variant="accent">{topic.dueCount}</Badge> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">复习队列很干净。保持每次学习后做一次小复习，记忆会更稳。</p>
            )}
            <div className="mt-4 border-t border-border pt-4">
              <Button asChild size="sm" variant="secondary" className="w-full">
                <Link href="/tasks">
                  去处理今日复习 <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="ws-panel">
        <div className="grid gap-0 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="flex items-start gap-3 p-6">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground">
              <Flame className="size-4" />
            </span>
            <div>
              <p className="ws-eyebrow">连续学习</p>
              <p className="ws-number mt-1 text-[1.6rem] leading-none">{focusStreak} 天</p>
              <p className="mt-1 text-[11px] text-muted-foreground">连续有专注记录</p>
            </div>
          </div>
          <div className="flex items-start gap-3 p-6">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground">
              <Target className="size-4" />
            </span>
            <div>
              <p className="ws-eyebrow">复习总量</p>
              <p className="ws-number mt-1 text-[1.6rem] leading-none">{learning.totalReviews} 张</p>
              <p className="mt-1 text-[11px] text-muted-foreground">已掌握 {learning.masteredReviews} 张</p>
            </div>
          </div>
          <div className="flex items-start gap-3 p-6">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground">
              <CalendarDays className="size-4" />
            </span>
            <div>
              <p className="ws-eyebrow">最近练习</p>
              <p className="ws-number mt-1 text-[1.6rem] leading-none">{progress?.today ?? 0} 题</p>
              <p className="mt-1 text-[11px] text-muted-foreground">今天完成的题目</p>
            </div>
          </div>
        </div>
      </section>

      <footer className="flex items-center justify-between border-t border-border pt-4 text-[11px] text-muted-foreground">
        <span>学习洞察只读取你的本地账号数据，不上传第三方。</span>
        <span className="font-mono uppercase tracking-[0.12em]">LEARNING · WEB VIEW</span>
      </footer>
    </article>
  );
}
