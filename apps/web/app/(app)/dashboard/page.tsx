import { buildDashboardPayload } from "@/lib/dashboard-data";
import { getGrowthInsights } from "@/lib/insights";
import { currentUserId } from "@/lib/session";
import type { GrowthInsight } from "@/lib/insight-model";
import { DashboardView } from "./dashboard-view";

/**
 * 成长驾驶舱（RSC）：首屏直接携带 summary / readiness / wellbeing / insights。
 * insights 由 lib/insights.ts 聚合真实记录；失败时降级为空，不阻塞首页渲染。
 */
export default async function DashboardPage() {
  const [payload, userId] = await Promise.all([buildDashboardPayload(), currentUserId()]);
  let insights: GrowthInsight | null = null;
  if (userId) {
    insights = await getGrowthInsights(userId, payload.readiness, payload.summary, { pulseDays: 28 }).catch(() => null);
  }
  return (
    <DashboardView
      initialSummary={payload.summary}
      initialReadiness={payload.readiness}
      initialInsights={insights}
    />
  );
}
