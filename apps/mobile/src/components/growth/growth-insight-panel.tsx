import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { PressableScale } from "@/components/pressable-scale";
import { Surface } from "@/components/surface";
import { ThemedIcon } from "@/components/themed-icon";
import { useTheme } from "@/theme";
import { radius, spacing, typography, type ThemeColors } from "@/theme/tokens";
import type { GrowthInsight } from "./growth-insights-model";

/**
 * 数据看板 · 下一步建议（数据 → 解释 → 行动 里的「行动」层）。
 *
 * 文案与排序全部来自 growth-insights-model.buildGrowthInsights（纯函数已单测），
 * 本组件只负责把 tone 映射成图标/色档，并把每条建议的入口接上路由。
 * 没有建议时整块不渲染 —— 不给用户看空标题。
 */
export function GrowthInsightPanel({ insights }: { insights: GrowthInsight[] }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const toneMeta = useMemo(
    () => ({
      focus: { icon: "bulb-outline" as const, color: colors.accentStrong, soft: colors.accentSoft },
      strength: { icon: "trending-up-outline" as const, color: colors.success, soft: colors.successSoft },
      rhythm: { icon: "calendar-outline" as const, color: colors.primary, soft: colors.primarySoft },
    }),
    [colors]
  );

  if (insights.length === 0) return null;

  return (
    <Surface tier="surface" corner={radius.card} padded={false} style={styles.card}>
      {insights.map((insight, index) => {
        const tone = toneMeta[insight.tone];
        const row = (
          <>
            <View style={[styles.iconChip, { backgroundColor: tone.soft }]}>
              <ThemedIcon name={tone.icon} size={15} color={tone.color} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.itemTitle}>{insight.title}</Text>
              <Text style={styles.itemBody}>{insight.body}</Text>
            </View>
            {insight.route && insight.actionLabel ? (
              <View style={[styles.action, { backgroundColor: tone.soft }]}>
                <Text style={[styles.actionText, { color: tone.color }]}>{insight.actionLabel}</Text>
                <ThemedIcon name="chevron-forward" size={10} color={tone.color} />
              </View>
            ) : null}
          </>
        );

        const isLast = index === insights.length - 1;
        return insight.route ? (
          <PressableScale
            key={insight.key}
            haptic
            scaleTo={0.99}
            hitSlop={4}
            onPress={() => router.push(insight.route as never)}
            style={[styles.row, !isLast && styles.rowDivider]}
            accessibilityRole="button"
            accessibilityLabel={`${insight.title}，${insight.body}${insight.actionLabel ? `，${insight.actionLabel}` : ""}`}
          >
            {row}
          </PressableScale>
        ) : (
          <View key={insight.key} style={[styles.row, !isLast && styles.rowDivider]} accessible accessibilityLabel={`${insight.title}，${insight.body}`}>
            {row}
          </View>
        );
      })}
    </Surface>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
    row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md, minHeight: 56 },
    rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    iconChip: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center" },
    copy: { flex: 1, minWidth: 0, gap: 2 },
    itemTitle: { ...typography.caption, fontWeight: "800", color: colors.text },
    itemBody: { ...typography.eyebrow, fontWeight: "400", color: colors.textMuted, lineHeight: 16 },
    action: {
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
      paddingHorizontal: spacing.sm,
      paddingVertical: 5,
      borderRadius: radius.pill,
      minHeight: 28,
    },
    actionText: { ...typography.eyebrow, fontWeight: "800" },
  });
