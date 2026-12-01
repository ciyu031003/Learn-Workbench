import type { Metadata } from "next";
import Link from "next/link";
import { Exam408Hub } from "@/components/exam/exam-408-hub";
import { getExam408Overview } from "@/lib/exam-408";
import { loadCardStats } from "@/lib/exam-408-cards";
import { currentUserId } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * 来源许可要求「不再分发」（db/migrations/071_exam_408_content.sql:226）：
 * 本专区页面不得被搜索引擎收录 → noindex, nofollow；robots.txt 另有 /learn/408 Disallow 兜底。
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function Exam408Page() {
  const [overview, userId] = await Promise.all([getExam408Overview(), currentUserId()]);
  const stats = userId ? await loadCardStats(userId).catch(() => null) : null;
  const mastery = stats && stats.totals.cards > 0
    ? Math.round((stats.totals.masteredCount / stats.totals.cards) * 100)
    : 0;

  return (
    <div className="flex flex-col gap-4">
      {stats ? (
        <section className="ws-panel flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="ws-eyebrow text-accent-strong">MY 408 · TODAY</span>
            <span className="text-sm">
              今日 <b className="ws-number text-[1.15rem]">{stats.today.done}</b>
              <span className="text-muted-foreground">/10 张</span>
            </span>
            <span className="text-sm">
              到期 <b className="ws-number text-[1.15rem] text-accent-strong">{stats.totals.dueCount}</b>
            </span>
            <span className="text-sm">
              掌握 <b className="ws-number text-[1.15rem]">{mastery}%</b>
            </span>
            <span className="text-sm text-muted-foreground">连续 {stats.streak} 天</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/learn/408/drill"
              className="press-scale inline-flex h-8 items-center rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground"
            >
              去刷卡
            </Link>
            <Link
              href="/insights/learning"
              className="inline-flex h-8 items-center rounded-xl border border-border px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              看学习数据
            </Link>
          </div>
        </section>
      ) : null}
      <Exam408Hub overview={overview} />
    </div>
  );
}
