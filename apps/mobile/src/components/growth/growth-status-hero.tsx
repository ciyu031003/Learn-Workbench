import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { AnimatedNumber } from "@/components/animated-number";
import { PressableScale } from "@/components/pressable-scale";
import { RingProgress } from "@/components/ring-progress";
import { Surface } from "@/components/surface";
import { ThemedIcon } from "@/components/themed-icon";
import { withAlpha } from "@/lib/chart-math";
import { useTheme } from "@/theme";
import { radius, spacing, tabularNums, typography, type ThemeColors } from "@/theme/tokens";
import type { GrowthMetricCard } from "./growth-insights-model";
import type { GrowthScreenData } from "./use-growth-data";

/**
 * 数据看板 · 今日状态 Hero（Apple 健康「活动环」信息结构 + 本项目主题色）。
 *
 * 四层同心环 = 习惯 / 饮水 / 运动 / 饮食，环色与下方四张指标卡一一对应；
 * 中心是今日状态分（computeDailyReadiness，与 Web 健康页同一口径）。
 * 环用已有的 <RingProgress>（自带 400ms 入场绘制 + reduced-motion 降级），
 * 数字用已有的 <AnimatedNumber>，**不新增任何动效点**。
 */

const STAGE = 182;
const RING_SIZES = [182, 152, 122, 92] as const;
const RING_STROKES = [9, 9, 8, 8] as const;

export function GrowthStatusHero({ growth, cards }: { growth: GrowthScreenData; cards: GrowthMetricCard[] }) {
  const { colors, dark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, dark), [colors, dark]);

  const ringColors = useMemo(
    () => [colors.primary, colors.teal, colors.accent, colors.lavender],
    [colors.primary, colors.teal, colors.accent, colors.lavender]
  );

  const score = growth.data === null ? null : growth.readiness.score;
  const verdict = growth.data === null ? "数据还在路上，稍等一下" : growth.readiness.verdict;

  return (
    <Surface tier="surface" corner={radius.panel} padded={false} style={styles.card}>
      <View pointerEvents="none" style={styles.glowA} />
      <View pointerEvents="none" style={styles.glowB} />

      <View style={styles.head}>
        <View style={styles.headLeft}>
          <Text style={styles.kicker}>TODAY</Text>
          <Text style={styles.title} accessibilityRole="header">
            今日状态
          </Text>
        </View>
        <PressableScale
          haptic
          scaleTo={0.94}
          hitSlop={10}
          onPress={() => router.push("/trends" as never)}
          style={styles.headAction}
          accessibilityRole="button"
          accessibilityLabel="打开趋势报告"
        >
          <Text style={styles.headActionText}>趋势</Text>
          <ThemedIcon name="chevron-forward" size={12} color={colors.primary} />
        </PressableScale>
      </View>

      <View style={styles.stage}>
        {cards.map((card, index) => {
          const size = RING_SIZES[index] ?? 92;
          const color = ringColors[index] ?? colors.primary;
          const inset = (STAGE - size) / 2;
          return (
            <View
              key={card.key}
              style={[
                styles.ringLayer,
                { width: size, height: size, left: inset, top: inset, opacity: card.ratio === null ? 0.45 : 1 },
              ]}
            >
              <RingProgress
                size={size}
                strokeWidth={RING_STROKES[index] ?? 8}
                progress={card.ratio ?? 0}
                color={color}
                trackColor={withAlpha(color, dark ? 0.24 : 0.14)}
              />
            </View>
          );
        })}
        <View pointerEvents="none" style={styles.stageCenter}>
          {score === null ? (
            <Text style={[styles.score, tabularNums]}>—</Text>
          ) : (
            <AnimatedNumber value={score} style={[styles.score, tabularNums]} accessibilityLabel={`今日状态 ${score} 分`} />
          )}
          <Text style={styles.scoreLabel}>今日状态</Text>
        </View>
      </View>

      <Text style={styles.verdict} numberOfLines={2}>
        {verdict}
      </Text>

      <View style={styles.metricGrid}>
        {cards.map((card, index) => (
          <PressableScale
            key={card.key}
            haptic
            scaleTo={0.98}
            hitSlop={4}
            onPress={() => router.push(card.route as never)}
            style={styles.metricCell}
            accessibilityRole="button"
            accessibilityLabel={`${card.label} ${card.valueLabel} ${card.unit}，${card.actionLabel}`}
          >
            <View style={styles.metricTop}>
              <View style={[styles.dot, { backgroundColor: ringColors[index] }]} />
              <Text style={styles.metricLabel}>{card.label}</Text>
              <Text style={[styles.metricValue, tabularNums]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {card.valueLabel}
              </Text>
              <Text style={styles.metricUnit}>{card.unit}</Text>
            </View>
            <View style={styles.metricTrack}>
              <View
                style={[
                  styles.metricFill,
                  {
                    width: `${Math.round((card.ratio ?? 0) * 100)}%`,
                    backgroundColor: ringColors[index],
                    opacity: card.ratio === null ? 0 : 1,
                  },
                ]}
              />
            </View>
          </PressableScale>
        ))}
      </View>

      <View style={styles.footRow}>
        <View style={styles.footChip}>
          <ThemedIcon name="flame" size={12} color={colors.accent} />
          <Text style={styles.footText}>连续 {growth.streakDays} 天</Text>
        </View>
        <View style={styles.footChip}>
          <ThemedIcon name="calendar-outline" size={12} color={colors.primary} />
          <Text style={styles.footText}>
            本周 {growth.recordedDays}/{growth.weekDays.length || 7} 天
          </Text>
        </View>
        <View style={styles.footSpacer} />
        <ThemedIcon name="chevron-forward" size={12} color={colors.textFaint} />
      </View>
    </Surface>
  );
}

const makeStyles = (colors: ThemeColors, dark: boolean) =>
  StyleSheet.create({
    card: { padding: spacing.lg + 2, overflow: "hidden" },
    glowA: {
      position: "absolute",
      top: -96,
      right: -72,
      width: 220,
      height: 220,
      borderRadius: 110,
      backgroundColor: colors.primarySoft,
      opacity: dark ? 0.34 : 0.42,
    },
    glowB: {
      position: "absolute",
      bottom: -110,
      left: -78,
      width: 210,
      height: 210,
      borderRadius: 105,
      backgroundColor: colors.accentSoft,
      opacity: dark ? 0.26 : 0.32,
    },
    head: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
    headLeft: { flex: 1, minWidth: 0 },
    kicker: { ...typography.eyebrow, color: colors.primary },
    title: { ...typography.hero, color: colors.text, marginTop: 2 },
    headAction: {
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
      minHeight: 32,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
    },
    headActionText: { ...typography.meta, fontWeight: "700", color: colors.primary },
    stage: { alignSelf: "center", width: STAGE, height: STAGE, marginTop: spacing.md, alignItems: "center", justifyContent: "center" },
    ringLayer: { position: "absolute" },
    stageCenter: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" },
    score: { width: 120, ...typography.numLg, color: colors.text, textAlign: "center" },
    scoreLabel: { ...typography.eyebrow, color: colors.textMuted, marginTop: 1 },
    verdict: { ...typography.meta, color: colors.textSecondary, textAlign: "center", marginTop: spacing.xs, lineHeight: 18 },
    metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.lg },
    metricCell: {
      width: "48%",
      flexGrow: 1,
      flexBasis: "45%",
      minHeight: 48,
      gap: 7,
      paddingHorizontal: 11,
      paddingVertical: 9,
      borderRadius: radius.control,
      backgroundColor: colors.surfaceMuted,
    },
    metricTop: { flexDirection: "row", alignItems: "baseline", gap: 4 },
    dot: { width: 6, height: 6, borderRadius: 3, marginBottom: 1 },
    metricLabel: { ...typography.micro, fontWeight: "600", color: colors.textMuted },
    metricValue: { marginLeft: "auto", ...typography.caption, fontWeight: "800", color: colors.text },
    metricUnit: { ...typography.eyebrow, fontWeight: "600", color: colors.textMuted },
    metricTrack: { height: 4, borderRadius: radius.pill, backgroundColor: colors.chartTrack, overflow: "hidden" },
    metricFill: { height: "100%", borderRadius: radius.pill },
    footRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.md },
    footChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: spacing.sm,
      paddingVertical: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
    },
    footText: { ...typography.eyebrow, fontWeight: "600", color: colors.textSecondary },
    footSpacer: { flex: 1 },
  });
