import { useMemo } from "react";
import { Text, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { PressableScale } from "@/components/pressable-scale";
import { RingProgress } from "@/components/ring-progress";
import { useTheme } from "@/theme";
import {
  radius,
  shadows,
  spacing,
  tabularNums,
  typography,
  type ThemeColors,
} from "@/theme/tokens";
import {
  EXAM408_DAILY_CARD_GOAL,
  formatAccuracy,
  resolveExam408TodayCopy,
  type Exam408CardStatsBoard,
} from "@/lib/exam-408-cards";

/**
 * 408 专区 · 今日冲刺卡。
 *
 * 把「今天刷了几张 / 还有多少到期和新卡 / 正确率 / 连续天数」压缩成一张卡，
 * 用一个可达成的 10 张目标降低启动成本；没有数据时仍然给出「开始」入口。
 */
export function Exam408TodayCard({
  board,
  loading,
  onStart,
}: {
  board: Exam408CardStatsBoard | null;
  loading: boolean;
  onStart: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const done = board?.today.done ?? 0;
  const due = board?.totals.dueCount ?? 0;
  const fresh = board?.totals.newCount ?? 0;
  const accuracy = board?.today.accuracy;
  const streak = board?.streak ?? 0;
  const goalPercent = Math.min(1, done / EXAM408_DAILY_CARD_GOAL);
  const { reached, title, meta, cta } = resolveExam408TodayCopy({
    hasBoard: Boolean(board),
    loading,
    done,
    due,
    fresh,
  });

  return (
    <View style={styles.card}>
      <View pointerEvents="none" style={styles.glow} />
      <View style={styles.top}>
        <RingProgress
          size={62}
          strokeWidth={7}
          progress={goalPercent}
          color={reached ? colors.success : undefined}
        >
          <Text maxFontSizeMultiplier={1.25} style={[styles.ringValue, tabularNums]}>{done}</Text>
          <Text maxFontSizeMultiplier={1.25} style={styles.ringUnit}>/{EXAM408_DAILY_CARD_GOAL} 张</Text>
        </RingProgress>
        <View style={styles.copy}>
          <Text style={styles.kicker}>DAILY 408</Text>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
        {streak > 0 ? (
          <View style={styles.streakPill}>
            <Icon name="flame" size={13} weight="fill" color={colors.warning} />
            <Text style={styles.streakText}>{streak}天</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.metricRow}>
        <Metric label="今日" value={done + "/" + EXAM408_DAILY_CARD_GOAL} styles={styles} />
        <Metric label="正确率" value={formatAccuracy(accuracy ?? null)} styles={styles} />
        <Metric label="连续" value={streak + "天"} styles={styles} />
      </View>

      <PressableScale
        haptic
        hitSlop={6}
        scaleTo={0.985}
        onPress={onStart}
        style={styles.cta}
        accessibilityRole="button"
        accessibilityLabel={cta + "，打开 408 刷卡"}
      >
        <Text style={styles.ctaText}>{cta}</Text>
        <Icon name="chevron" size={14} weight="bold" color={colors.primary} />
      </PressableScale>
    </View>
  );
}

function Metric({
  label,
  value,
  styles,
}: {
  label: string;
  value: string;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, tabularNums]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  ({
    card: {
      position: "relative",
      overflow: "hidden",
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.panel,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      ...shadows.card,
    },
    glow: {
      position: "absolute",
      top: -60,
      right: -40,
      width: 150,
      height: 150,
      borderRadius: 75,
      backgroundColor: colors.primarySoft,
      opacity: 0.55,
    },
    top: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
    ringValue: { ...typography.callout, fontWeight: "800", color: colors.text },
    ringUnit: { ...typography.micro, color: colors.textMuted },
    copy: { flex: 1, minWidth: 0, gap: 1 },
    kicker: { ...typography.eyebrow, color: colors.primary, letterSpacing: 1 },
    title: { ...typography.callout, fontWeight: "800", color: colors.text },
    meta: { ...typography.micro, color: colors.textMuted },
    streakPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.warningSoft,
    },
    streakText: { ...typography.eyebrow, fontWeight: "700", color: colors.warning, ...tabularNums },
    metricRow: {
      flexDirection: "row",
      gap: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radius.card,
      backgroundColor: colors.surfaceMuted,
    },
    metric: { flex: 1, alignItems: "center", gap: 1 },
    metricValue: { ...typography.caption, fontWeight: "800", color: colors.text },
    metricLabel: { ...typography.eyebrow, color: colors.textMuted },
    cta: {
      minHeight: 40,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: radius.control,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.border,
    },
    ctaText: { ...typography.caption, fontWeight: "800", color: colors.primary },
  }) as const;
