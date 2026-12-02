import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Surface } from "@/components/surface";
import { ThemedIcon } from "@/components/themed-icon";
import { useTheme } from "@/theme";
import { radius, spacing, tabularNums, typography, type ThemeColors } from "@/theme/tokens";
import { NO_RECORD } from "./growth-format";
import type { GrowthScreenData } from "./use-growth-data";

/**
 * 数据看板 · 本周一致性（GitHub 贡献格 / 健康周报的「节奏」表达）。
 *
 * 7 根柱子 = 近 7 天逐日饮水完成度（真实值，缺数据不画）；柱顶小圆点 = 当天有饮食记录；
 * 今天单独用强调色描边。下方三格是「记录天数 / 连续天数 / 今日完成度」。
 * 刻意不把「没有记录」画成 0 高度实心柱 —— 空白就是空白，用户能分清「没记」和「没做」。
 */
export function GrowthConsistency({ growth }: { growth: GrowthScreenData }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const days = growth.weekDays;
  const total = days.length || 7;
  const completionPct = growth.completion.percent;

  return (
    <Surface tier="surface" corner={radius.card} padded={false} style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headLeft}>
          <Text style={styles.kicker}>THIS WEEK</Text>
          <Text style={styles.title} accessibilityRole="header">
            本周一致性
          </Text>
        </View>
        <View style={styles.headPill}>
          <Text style={styles.headPillText}>
            {growth.recordedDays}/{total} 天
          </Text>
        </View>
      </View>

      <View style={styles.strip}>
        {days.map((day, index) => {
          const water = growth.waterByDay[index] ?? null;
          const ratio =
            water === null || !Number.isFinite(water) || water <= 0
              ? null
              : Math.min(1, water / Math.max(1, growth.waterTarget));
          const hasDiet = (growth.trendItems[index]?.value ?? 0) > 0;
          return (
            <View
              key={day.key}
              style={styles.dayCol}
              accessible
              accessibilityLabel={`${day.isToday ? "今天，" : ""}${day.key}，${
                water === null ? "没有饮水数据" : `饮水 ${Math.round(water)} 毫升`
              }${hasDiet ? "，有饮食记录" : ""}`}
            >
              <View style={[styles.dayTrack, day.isToday && styles.dayTrackToday]}>
                {ratio === null ? (
                  <Text style={styles.dayEmpty}>{NO_RECORD}</Text>
                ) : (
                  <View
                    style={[
                      styles.dayFill,
                      {
                        height: `${Math.max(8, Math.round(ratio * 100))}%`,
                        backgroundColor: day.isToday ? colors.accent : colors.primary,
                      },
                    ]}
                  />
                )}
                {hasDiet ? <View style={[styles.dietDot, { backgroundColor: colors.teal }]} /> : null}
              </View>
              <Text style={[styles.dayLabel, day.isToday && styles.dayLabelToday]}>{day.label}</Text>
            </View>
          );
        })}
      </View>

      <View style={styles.stats}>
        <Stat label="记录" value={`${growth.recordedDays}/${total}`} hint="天" />
        <View style={styles.divider} />
        <Stat label="连续" value={String(growth.streakDays)} hint="天" />
        <View style={styles.divider} />
        <Stat label="今日完成" value={completionPct === null ? NO_RECORD : String(completionPct)} hint="%" accent={completionPct !== null} />
      </View>

      <View style={styles.captionRow}>
        <ThemedIcon name="information-circle-outline" size={12} color={colors.textFaint} />
        <Text style={styles.caption}>柱子是当天饮水完成度，圆点代表有饮食记录；空白表示当天没有记录。</Text>
      </View>
    </Surface>
  );
}

function Stat({ label, value, hint, accent = false }: { label: string; value: string; hint: string; accent?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <View style={styles.statValueRow}>
        <Text style={[styles.statValue, tabularNums, accent && styles.statValueAccent]}>{value}</Text>
        <Text style={styles.statHint}>{hint}</Text>
      </View>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: { padding: spacing.lg, gap: spacing.md },
    head: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
    headLeft: { flex: 1, minWidth: 0 },
    kicker: { ...typography.eyebrow, color: colors.teal },
    title: { ...typography.section, color: colors.text, marginTop: 2 },
    headPill: {
      minHeight: 26,
      paddingHorizontal: 10,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
      alignItems: "center",
      justifyContent: "center",
    },
    headPillText: { ...typography.eyebrow, fontWeight: "700", color: colors.textSecondary },
    strip: { flexDirection: "row", alignItems: "flex-end", gap: 6, height: 82 },
    dayCol: { flex: 1, alignItems: "center", gap: 6, height: "100%", justifyContent: "flex-end" },
    dayTrack: {
      width: "100%",
      maxWidth: 34,
      flex: 1,
      borderRadius: 9,
      backgroundColor: colors.surfaceMuted,
      overflow: "hidden",
      justifyContent: "flex-end",
      alignItems: "center",
    },
    dayTrackToday: { borderWidth: 1.5, borderColor: colors.accent },
    dayFill: { width: "100%", borderRadius: 7 },
    dayEmpty: { ...typography.eyebrow, color: colors.textFaint, marginBottom: 6 },
    dietDot: { position: "absolute", top: 5, width: 5, height: 5, borderRadius: 3 },
    dayLabel: { ...typography.eyebrow, fontWeight: "600", color: colors.textMuted },
    dayLabelToday: { color: colors.accentStrong, fontWeight: "800" },
    stats: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      paddingTop: spacing.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    stat: { flex: 1, gap: 1 },
    statLabel: { ...typography.eyebrow, color: colors.textMuted },
    statValueRow: { flexDirection: "row", alignItems: "baseline", gap: 2 },
    statValue: { ...typography.title2, color: colors.text },
    statValueAccent: { color: colors.accentStrong },
    statHint: { ...typography.eyebrow, color: colors.textMuted },
    divider: { width: StyleSheet.hairlineWidth, height: 26, backgroundColor: colors.border },
    captionRow: { flexDirection: "row", alignItems: "flex-start", gap: 4 },
    caption: { flex: 1, ...typography.eyebrow, fontWeight: "400", color: colors.textFaint, lineHeight: 15 },
  });
