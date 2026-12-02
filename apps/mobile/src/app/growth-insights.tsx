import { useMemo, useState } from "react";
import Animated from "react-native-reanimated";
import { RefreshControl, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { ThemedIcon } from "@/components/themed-icon";
import { ScreenHeaderLargeTitle, ScreenHeaderStickyBar, useLargeTitleHeader } from "@/components/screen-header";
import { SectionTitle } from "@/components/v2/section-title";
import { PressableScale } from "@/components/pressable-scale";
import { EntryCard } from "@/components/entry-card";
import { ListGroup } from "@/components/list-row";
import { GrowthConsistency } from "@/components/growth/growth-consistency";
import { GrowthInsightPanel } from "@/components/growth/growth-insight-panel";
import { buildGrowthInsights, buildGrowthMetricCards } from "@/components/growth/growth-insights-model";
import { GrowthInsightsSkeleton } from "@/components/growth/growth-skeleton";
import { GrowthReveal } from "@/components/growth/growth-reveal";
import { GrowthStatusHero } from "@/components/growth/growth-status-hero";
import { GrowthTodayRecords } from "@/components/growth/growth-records";
import { GrowthTrendGrid } from "@/components/growth/growth-trend-grid";
import { HealthPrintShare } from "@/components/growth/health-print-share";
import { EXERCISE_TARGET_MIN } from "@/components/growth/growth-format";
import { useGrowthData } from "@/components/growth/use-growth-data";
import { useTabBarSpace } from "@/lib/use-tab-bar-space";
import { useTheme } from "@/theme";
import { radius, spacing, typography, type ThemeColors } from "@/theme/tokens";

/**
 * 数据看板（/growth-insights）· 成长页的二级明细页。
 *
 * 2026-12 重构后的信息层级（数据 → 解释 → 行动）：
 *   ① 今日状态 Hero：四层同心环（习惯 / 饮水 / 运动 / 饮食）+ 状态分 + 四格指标；
 *   ② 本周一致性：近 7 天逐日饮水完成度 + 饮食记录点 + 记录/连续/完成度；
 *   ③ 下一步建议：纯函数从真实数据生成最多 3 条「补短板 / 保优势 / 续节奏」；
 *   ④ 趋势：体重曲线 + 饮食热量柱图 + 训练 / 睡眠 / 饮水环；
 *   ⑤ 今日记录：原有明细（饮食 / 训练 / 饮水），保留在页面后半段；
 *   ⑥ 更多入口：习惯 / 领域 / 闪光卡 / 健康打印卡 / 趋势报告。
 *
 * 数据口径不变（useGrowthData 六路并行 + 本机睡眠）：缺数据一律「—」，
 * 不把「没记录」当 0；聚合失败保留上次数据并给重试入口。
 * 动效只复用既有 RingProgress / AnimatedNumber / GrowthReveal，不新增动画点。
 */
export default function GrowthInsightsScreen() {
  const growth = useGrowthData();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const headerScroll = useLargeTitleHeader();
  /** 子页盖住底栏，只留安全区（useTabBarSpace 按路由自适应） */
  const tabBarSpace = useTabBarSpace();
  const [printOpen, setPrintOpen] = useState(false);

  const metricCards = useMemo(
    () =>
      buildGrowthMetricCards({
        habitsDone: growth.data ? growth.data.habits.done : null,
        habitsScheduled: growth.data && growth.data.habits.scheduled > 0 ? growth.data.habits.scheduled : null,
        waterMl: growth.waterMl,
        waterTargetMl: growth.waterTarget,
        waterRecorded: growth.waterRecorded,
        exerciseMinutes: growth.data ? growth.exerciseMinutes : null,
        exerciseTargetMinutes: EXERCISE_TARGET_MIN,
        dietKcal: growth.dietKcal,
        dietTargetKcal: growth.dietTarget,
      }),
    [
      growth.data,
      growth.waterMl,
      growth.waterTarget,
      growth.waterRecorded,
      growth.exerciseMinutes,
      growth.dietKcal,
      growth.dietTarget,
    ]
  );

  const insights = useMemo(
    () =>
      buildGrowthInsights({
        metrics: metricCards,
        recordedDays: growth.recordedDays,
        streakDays: growth.streakDays,
      }),
    [metricCards, growth.recordedDays, growth.streakDays]
  );

  return (
    <View style={styles.root}>
      <ScreenHeaderStickyBar title="数据看板" backTo="/wellness" scrollY={headerScroll.scrollY} />
      <Animated.ScrollView
        onScroll={headerScroll.onScroll}
        scrollEventThrottle={16}
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarSpace }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl {...growth.control} />}
      >
        <ScreenHeaderLargeTitle title="数据看板" subtitle="今天的状态、本周节奏与趋势，一屏读懂" />

        {/* 聚合接口失败：明确提示 + 一键重试（与成长页同一交互） */}
        {growth.dailyFailed ? (
          <PressableScale
            haptic
            scaleTo={0.98}
            hitSlop={4}
            style={styles.errorBar}
            accessibilityRole="button"
            accessibilityLabel="重试加载成长数据"
            onPress={() => void growth.load()}
          >
            <ThemedIcon name="cloud-offline-outline" size={16} color={colors.danger} />
            <Text style={styles.errorText}>
              {growth.data ? "刚才的数据没刷新成功，点这里重试" : "成长数据没加载出来，点这里重试"}
            </Text>
            <ThemedIcon name="refresh" size={16} color={colors.danger} />
          </PressableScale>
        ) : null}

        {growth.showSkeleton ? (
          <GrowthInsightsSkeleton />
        ) : (
          <>
            <GrowthReveal index={0}>
              <GrowthStatusHero growth={growth} cards={metricCards} />
            </GrowthReveal>

            <GrowthReveal index={1} style={styles.section}>
              <GrowthConsistency growth={growth} />
            </GrowthReveal>

            <SectionTitle title="下一步" right={<Text style={styles.sectionMeta}>按真实记录生成</Text>} />
            <GrowthReveal index={2}>
              <GrowthInsightPanel insights={insights} />
            </GrowthReveal>

            <SectionTitle title="趋势" right={<Text style={styles.sectionMeta}>近 7 天</Text>} />
            <GrowthReveal index={3}>
              <GrowthTrendGrid growth={growth} />
            </GrowthReveal>

            <SectionTitle title="今日记录" right={<Text style={styles.sectionMeta}>最近记录</Text>} />
            <GrowthReveal index={4}>
              <GrowthTodayRecords growth={growth} />
            </GrowthReveal>

            <SectionTitle title="更多" right={<Text style={styles.sectionMeta}>入口</Text>} />
            <GrowthReveal index={5}>
              <ListGroup>
                <EntryCard
                  size="row"
                  icon="checkmark-done-outline"
                  tone="primary"
                  title="今日习惯"
                  meta={
                    growth.data && growth.data.habits.scheduled > 0
                      ? `${growth.data.habits.done}/${growth.data.habits.scheduled} 项 · 本周完成率 ${growth.habitPct}%`
                      : "还没有习惯计划，去建一个每天能坚持的小习惯"
                  }
                  onPress={() => router.push("/habits" as never)}
                  accessibilityLabel="今日习惯，打开习惯页"
                />
                <EntryCard
                  size="row"
                  icon="pulse-outline"
                  tone="teal"
                  title="领域追踪"
                  meta="跑量 / 体重 / 通用计量"
                  onPress={() => router.push("/trackers" as never)}
                  accessibilityLabel="领域追踪，打开领域健康页"
                />
                <EntryCard
                  size="row"
                  icon="sparkles-outline"
                  tone="warning"
                  title="运动闪光卡"
                  meta="战绩 · 装备 · 绝技，实时镭射卡面"
                  onPress={() => router.push("/sports-card" as never)}
                  accessibilityLabel="运动闪光卡，打开闪光时刻卡面"
                />
                <EntryCard
                  size="row"
                  icon="print-outline"
                  tone="accent"
                  title="健康打印卡"
                  meta="四项数据打印成一张纸 · 底部带专属条形码"
                  onPress={() => setPrintOpen(true)}
                  accessibilityLabel="健康打印卡，预览并导出"
                />
                <EntryCard
                  size="row"
                  icon="stats-chart-outline"
                  tone="primary"
                  title="趋势报告"
                  meta={
                    growth.recordDays > 0
                      ? `近 7 天饮食记录 ${growth.recordDays} 天 · 均 ${growth.avgKcal} kcal`
                      : "饮食热量 · 运动时长 · 训练负荷，全屏一起看"
                  }
                  last
                  onPress={() => router.push("/trends" as never)}
                  accessibilityLabel="趋势报告，打开趋势分析页"
                />
              </ListGroup>
            </GrowthReveal>

            {/* 明细看完还有下一步：回到成长页（栈已存在，返回即可） */}
            <PressableScale
              haptic
              scaleTo={0.98}
              hitSlop={10}
              onPress={() => {
                // 栈里有上一页就真 pop（保留原生返回动画）；深链直达时兜底回成长页
                if (typeof router.canGoBack === "function" && router.canGoBack()) router.back();
                else router.replace("/wellness" as never);
              }}
              style={styles.backLink}
              accessibilityRole="button"
              accessibilityLabel="返回成长页"
            >
              <ThemedIcon name="chevron-back" size={13} color={colors.primary} />
              <Text style={styles.backLinkText}>回到成长页</Text>
            </PressableScale>
          </>
        )}
      </Animated.ScrollView>

      <HealthPrintShare
        visible={printOpen}
        onClose={() => setPrintOpen(false)}
        data={{
          rangeLabel: "今日健康",
          dateText: todayLabel(),
          metrics: [
            {
              key: "sleep",
              label: "睡眠",
              value: growth.sleepHours === null ? "—" : growth.sleepHours.toFixed(1),
              unit: "h",
              ratio: growth.sleepHours === null ? 0 : growth.sleepHours / 8,
            },
            {
              key: "food",
              label: "饮食",
              value: String(growth.data?.fitness.nutritionKcal ?? 0),
              unit: "kcal",
              ratio: (growth.data?.fitness.nutritionKcal ?? 0) / 2000,
            },
            {
              key: "train",
              label: "训练",
              value: String(growth.data?.fitness.workoutMinutes ?? 0),
              unit: "min",
              ratio: (growth.data?.fitness.workoutMinutes ?? 0) / 60,
            },
            { key: "water", label: "饮水", value: String(growth.waterMl), unit: "ml", ratio: growth.waterMl / 2000 },
          ],
          seed:
            "health-" +
            new Date().toISOString().slice(0, 10) +
            "-" +
            growth.waterMl +
            "-" +
            (growth.data?.fitness.nutritionKcal ?? 0),
        }}
      />
    </View>
  );
}

/** 中文日期（不依赖 Intl：Android Hermes 上 toLocaleDateString 会回落到英文） */
function todayLabel() {
  const d = new Date();
  const week = "日一二三四五六"[d.getDay()];
  return d.getMonth() + 1 + " 月 " + d.getDate() + " 日 · 周" + week;
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.canvas },
    scroll: { flex: 1, backgroundColor: "transparent" },
    content: { paddingHorizontal: spacing.lg },
    section: { marginTop: spacing.sm },
    sectionMeta: { ...typography.meta, color: colors.textMeta },
    errorBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      borderRadius: radius.control,
      borderWidth: 1,
      borderColor: colors.danger,
      backgroundColor: colors.dangerSoft,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      marginBottom: spacing.sm,
    },
    errorText: { flex: 1, ...typography.caption, fontWeight: "600", color: colors.danger },
    backLink: {
      alignSelf: "center",
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.xs,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
      marginTop: spacing.lg,
    },
    backLinkText: { ...typography.meta, fontWeight: "600", color: colors.primary },
  });
