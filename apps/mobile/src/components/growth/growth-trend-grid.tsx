import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { PressableScale } from "@/components/pressable-scale";
import { RingProgress } from "@/components/ring-progress";
import { Surface } from "@/components/surface";
import { ThemedIcon } from "@/components/themed-icon";
import { BarChart } from "@/components/v2/bar-chart";
import { AreaChart } from "@/components/v2/charts";
import { useTheme } from "@/theme";
import { radius, spacing, tabularNums, typography, type ThemeColors } from "@/theme/tokens";
import { NO_RECORD } from "./growth-format";
import type { GrowthScreenData } from "./use-growth-data";

/**
 * 数据看板 · 趋势区（健康周报 / BoardUI 仪表盘的组织方式）。
 *
 * 体重占通栏（唯一需要完整曲线的指标），饮食热量 / 训练 / 睡眠 / 饮水四张半卡
 * 统一「环 + 主值 + 口径」结构，点任意一张进对应详情页。
 * 图表全部复用 v2 图表库（AreaChart / BarChart，均为纯静态 + 已单测几何），
 * 环复用 RingProgress；本文件不新增动画点。
 */

const WEEK_WORKOUT_TARGET = 3;
const SLEEP_TARGET_HOURS = 8;

export function GrowthTrendGrid({ growth }: { growth: GrowthScreenData }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const weight = growth.weightValue;
  const weightSpark = growth.weightSpark;
  const delta = growth.weekWeightDelta;
  const hasDietTrend = growth.recordDays > 0;

  const workoutRatio = growth.workoutsFailed ? null : Math.min(1, growth.weekWorkouts / WEEK_WORKOUT_TARGET);
  const sleepRatio = growth.sleepHours === null ? null : Math.min(1, growth.sleepHours / SLEEP_TARGET_HOURS);
  const waterRatio = growth.waterRecorded ? Math.min(1, growth.waterMl / Math.max(1, growth.waterTarget)) : null;

  return (
    <View style={styles.grid}>
      <PressableScale
        haptic
        scaleTo={0.99}
        hitSlop={4}
        onPress={() => router.push("/trends" as never)}
        style={styles.full}
        accessibilityRole="button"
        accessibilityLabel="体重趋势，打开趋势报告"
      >
        <Surface tier="surface" corner={radius.card} style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>体重</Text>
            <View style={styles.tail}>
              <Text style={styles.cardMeta}>近 7 天</Text>
              <ThemedIcon name="chevron-forward" size={12} color={colors.textFaint} />
            </View>
          </View>

          <View style={styles.weightTop}>
            <Text style={[styles.weightValue, tabularNums]}>
              {weight ? weight.weightKg.toFixed(1) : NO_RECORD}
            </Text>
            <Text style={styles.weightUnit}>kg</Text>
            {delta !== null ? (
              <View
                style={[
                  styles.deltaPill,
                  { backgroundColor: delta > 0 ? colors.accentSoft : delta < 0 ? colors.successSoft : colors.surfaceMuted },
                ]}
              >
                <ThemedIcon
                  name={delta === 0 ? "remove" : delta > 0 ? "chevron-up" : "chevron-down"}
                  size={10}
                  color={delta > 0 ? colors.accentStrong : delta < 0 ? colors.success : colors.textMuted}
                />
                <Text
                  style={[
                    styles.deltaText,
                    { color: delta > 0 ? colors.accentStrong : delta < 0 ? colors.success : colors.textMuted },
                  ]}
                >
                  {Math.abs(delta).toFixed(1)} kg
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.weightChart}>
            {weightSpark.length >= 2 ? (
              <AreaChart
                series={[{ values: weightSpark, color: colors.accent }]}
                height={64}
                min={growth.weightSparkMin}
                max={growth.weightSparkMax}
                showEndDot
                legend={false}
              />
            ) : (
              <View style={styles.chartEmptyBox}>
                <ThemedIcon name="body-outline" size={16} color={colors.textFaint} />
                <Text style={styles.chartEmpty}>{weight ? "再记一次体重就能看到曲线" : "记录体重后按天画出曲线"}</Text>
              </View>
            )}
          </View>
          <Text style={styles.cardFoot} numberOfLines={1}>
            {growth.weightMeta}
          </Text>
        </Surface>
      </PressableScale>

      <PressableScale
        haptic
        scaleTo={0.98}
        hitSlop={4}
        onPress={() => router.push("/nutrition" as never)}
        style={styles.half}
        accessibilityRole="button"
        accessibilityLabel="饮食热量趋势，打开饮食页"
      >
        <Surface tier="surface" corner={radius.card} style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>饮食热量</Text>
            <ThemedIcon name="chevron-forward" size={12} color={colors.textFaint} />
          </View>
          <View style={styles.valueRow}>
            <Text style={[styles.value, tabularNums]}>{hasDietTrend ? String(growth.avgKcal) : NO_RECORD}</Text>
            <Text style={styles.unit}>kcal</Text>
          </View>
          <Text style={styles.cardFoot}>
            {hasDietTrend ? `日均 · ${growth.recordDays}/7 天有记录` : "本周还没有饮食记录"}
          </Text>
          <View style={styles.barChart}>
            {hasDietTrend ? (
              <BarChart items={growth.trendItems} height={52} />
            ) : (
              <Text style={styles.chartEmpty}>记一餐后按天画出柱图</Text>
            )}
          </View>
        </Surface>
      </PressableScale>

      <MetricCard
        title="训练"
        value={growth.workoutsFailed ? NO_RECORD : String(growth.weekWorkouts)}
        unit="次"
        hint={growth.trainingRecorded ? `今日 ${growth.exerciseMinutes} 分钟` : "本周目标 3 次"}
        ratio={workoutRatio}
        color={colors.success}
        onPress={() => router.push("/workout" as never)}
        accessibilityLabel="训练趋势，打开训练页"
        styles={styles}
      />

      <MetricCard
        title="睡眠"
        value={growth.sleepHours === null ? NO_RECORD : growth.sleepHours.toFixed(1)}
        unit="h"
        hint={growth.sleepHours === null ? "还没有睡眠记录" : `目标 ${SLEEP_TARGET_HOURS} 小时`}
        ratio={sleepRatio}
        color={colors.lavender}
        onPress={() => router.push("/sleep" as never)}
        accessibilityLabel="睡眠趋势，打开睡眠页"
        styles={styles}
      />

      <MetricCard
        title="饮水"
        value={(growth.waterMl / 1000).toFixed(1)}
        unit="L"
        hint={`目标 ${(growth.waterTarget / 1000).toFixed(1)} L`}
        ratio={waterRatio}
        color={colors.teal}
        onPress={() => router.push("/nutrition" as never)}
        accessibilityLabel="饮水趋势，打开饮食与饮水页"
        styles={styles}
      />
    </View>
  );
}

function MetricCard({
  title,
  value,
  unit,
  hint,
  ratio,
  color,
  onPress,
  accessibilityLabel,
  styles,
}: {
  title: string;
  value: string;
  unit: string;
  hint: string;
  ratio: number | null;
  color: string;
  onPress: () => void;
  accessibilityLabel: string;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <PressableScale
      haptic
      scaleTo={0.98}
      hitSlop={4}
      onPress={onPress}
      style={styles.half}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Surface tier="surface" corner={radius.card} style={styles.card}>
        <View style={styles.cardHead}>
          <Text style={styles.cardTitle}>{title}</Text>
          <ThemedIcon name="chevron-forward" size={12} color={color} />
        </View>
        <View style={styles.metricBody}>
          <RingProgress size={54} strokeWidth={6} progress={ratio ?? 0} color={color}>
            <Text style={styles.ringText}>{ratio === null ? NO_RECORD : `${Math.round(ratio * 100)}%`}</Text>
          </RingProgress>
          <View style={styles.metricCopy}>
            <View style={styles.valueRow}>
              <Text style={[styles.value, tabularNums]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {value}
              </Text>
              <Text style={styles.unit}>{unit}</Text>
            </View>
            <Text style={styles.cardFoot} numberOfLines={2}>
              {hint}
            </Text>
          </View>
        </View>
      </Surface>
    </PressableScale>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
    full: { width: "100%" },
    half: { width: "48%", flexGrow: 1, flexBasis: "45%" },
    card: { padding: spacing.md + 2, gap: spacing.sm, minHeight: 132 },
    cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.xs },
    cardTitle: { ...typography.caption, fontWeight: "800", color: colors.text },
    tail: { flexDirection: "row", alignItems: "center", gap: 2 },
    cardMeta: { ...typography.eyebrow, fontWeight: "600", color: colors.textMuted },
    weightTop: { flexDirection: "row", alignItems: "baseline", gap: 4 },
    weightValue: { ...typography.title1, color: colors.text },
    weightUnit: { ...typography.meta, fontWeight: "600", color: colors.textMuted },
    deltaPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 1,
      marginLeft: spacing.sm,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: radius.pill,
    },
    deltaText: { ...typography.eyebrow, fontWeight: "800" },
    weightChart: { height: 64, justifyContent: "center" },
    chartEmptyBox: { flexDirection: "row", alignItems: "center", gap: 6, justifyContent: "center" },
    chartEmpty: { ...typography.eyebrow, fontWeight: "500", color: colors.textFaint },
    cardFoot: { ...typography.eyebrow, fontWeight: "500", color: colors.textMuted, lineHeight: 15 },
    valueRow: { flexDirection: "row", alignItems: "baseline", gap: 2 },
    value: { ...typography.num, color: colors.text },
    unit: { ...typography.eyebrow, fontWeight: "600", color: colors.textMuted },
    barChart: { height: 54, justifyContent: "center" },
    metricBody: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: 2 },
    metricCopy: { flex: 1, minWidth: 0, gap: 2 },
    ringText: { ...typography.eyebrow, fontWeight: "800", color: colors.text },
  });
