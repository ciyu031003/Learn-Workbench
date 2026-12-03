import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { ThemedIcon } from "@/components/themed-icon";
import { readableAccent } from "@/lib/habit-accent";
import { habitIconName } from "@/lib/habit-icons";
import { haptics } from "@/lib/haptics";
import { nextHabitToggle } from "@/lib/today-plan";
import { useTheme } from "@/theme";
import { radius, shadows, spacing, typography, type ThemeColors } from "@/theme/tokens";
import type { TodayHabitRow } from "./use-today-screen";
import { TodaySectionHead } from "./today-section-head";

/**
 * 今日习惯（Day Sheet 卡片版）。
 *
 * 旧版只是一排 30px 小胶囊：没有图标、看不到连续天数、空态整块消失。现在改成与
 * 「今天只做三件事」同层级的白卡：
 *   区块头（2/4 + 管理）→ 顶部进度条 → 每行（图标 / 名称 / 进度与连续天数 / 勾选）
 * 整行可点，命中区 56pt；布尔习惯切换，量化习惯每次 +1，完成后点按清零。
 * 不使用假数据：没有连续记录时显示「今天开始」，未排期/已并入任务都有明确空态。
 */
export function TodayHabitLine({
  habits,
  totalScheduled,
  scheduledDone,
  onToggleHabit,
  fireBurst,
  onPlanProgress,
  onManageHabits,
  onManageTasks,
}: {
  habits: TodayHabitRow[];
  /** 今天排期的习惯总数（含已并入任务的），用于区分“没设置”和“已并入计划” */
  totalScheduled: number;
  /** 今天排期习惯里已完成的数量（含已并入任务的） */
  scheduledDone: number;
  onToggleHabit: (habit: TodayHabitRow) => void;
  /** 打卡成功时的轻庆祝 */
  fireBurst?: (kicker: string, title: string, subtitle?: string) => void;
  /** 打卡后重新评估「今日计划是否全部完成」 */
  onPlanProgress?: () => void;
  onManageHabits: () => void;
  onManageTasks: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const total = habits.length;
  /** 进度按“今天全部排期习惯”算：否则独立习惯全做完会把绿色进度条误报成 100%。 */
  const progress = totalScheduled > 0 ? scheduledDone / totalScheduled : 0;
  const allDone = totalScheduled > 0 && scheduledDone === totalScheduled;
  const empty = total === 0;
  const linkedOnly = empty && totalScheduled > 0;
  const linkedCount = Math.max(0, totalScheduled - total);

  return (
    <View style={styles.section}>
      <TodaySectionHead
        title="今日习惯"
        meta={totalScheduled > 0 ? `${scheduledDone} / ${totalScheduled}` : undefined}
        action={{
          label: total > 0 ? "管理 →" : "设置 →",
          accessibilityLabel: total > 0 ? "管理每日习惯" : "去设置每日习惯",
          onPress: onManageHabits,
        }}
      />

      {empty ? (
        <Pressable
          hitSlop={4}
          onPress={() => {
            haptics.light();
            (linkedOnly ? onManageTasks : onManageHabits)();
          }}
          style={({ pressed }) => [styles.emptyCard, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={
            linkedOnly ? "查看已并入计划的今日习惯" : "今天还没有排期习惯，去设置习惯"
          }
        >
          <View style={styles.emptyIcon}>
            <Icon name={linkedOnly ? "check" : "sparkle"} size={18} weight="duotone" color={colors.primary} />
          </View>
          <View style={styles.emptyBody}>
            <Text style={styles.emptyTitle}>
              {linkedOnly ? "今天的习惯已并入上方计划" : "今天还没有排期习惯"}
            </Text>
            <Text style={styles.emptyHint} numberOfLines={2}>
              {linkedOnly
                ? "勾选上方「[习惯]」任务即可同步打卡，不用重复操作。"
                : "用一个很小的习惯，给今天一个确定的开始。"}
            </Text>
          </View>
          <Icon name="chevron" size={16} weight="bold" color={colors.primary} />
        </Pressable>
      ) : (
        <View style={styles.card}>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.round(progress * 100)}%` },
                allDone && styles.progressDone,
              ]}
            />
          </View>

          {habits.map((habit, i) => {
            const target = habit.targetValue && habit.targetValue > 0 ? habit.targetValue : null;
            const progressText = !habit.isBoolean
              ? `${habit.value}/${target ?? 1}${habit.unit ? " " + habit.unit : ""}`
              : null;
            const streakText = habit.streak > 0 ? `连续 ${habit.streak} 天` : "今天开始";
            const subtitle = progressText ? `${progressText} · ${streakText}` : streakText;
            const accent = readableAccent(habit.color, colors.primary);
            return (
              <Pressable
                key={habit.id}
                onPress={() => {
                  const next = nextHabitToggle(habit);
                  if (next.done) {
                    fireBurst?.("习惯打卡", habit.name, "今天的习惯又稳了一项");
                    onPlanProgress?.();
                    haptics.success();
                  } else haptics.light();
                  onToggleHabit(habit);
                }}
                style={({ pressed }) => [
                  styles.row,
                  i > 0 && styles.rowDivider,
                  habit.done && styles.rowDone,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: habit.done }}
                accessibilityLabel={
                  habit.name +
                  (habit.done
                    ? "，已完成，点按取消"
                    : habit.isBoolean
                      ? "，未完成，点按打卡"
                      : `，今日 ${habit.value}/${target ?? 1}，点按记录一次`)
                }
              >
                <View style={[styles.iconChip, habit.done && styles.iconChipDone]}>
                  <ThemedIcon
                    name={habitIconName(habit.icon)}
                    size={19}
                    color={habit.done ? colors.success : accent}
                  />
                </View>

                <View style={styles.mid}>
                  <Text style={[styles.title, habit.done && styles.titleDone]} numberOfLines={1}>
                    {habit.name}
                  </Text>
                  <View style={styles.subRow}>
                    {habit.streak > 0 ? (
                      <Icon name="flame" size={11} weight="fill" color={colors.warning} />
                    ) : null}
                    <Text style={[styles.subtitle, habit.done && styles.subtitleDone]} numberOfLines={1}>
                      {subtitle}
                    </Text>
                  </View>
                </View>

                <View style={[styles.check, habit.done && styles.checkDone]}>
                  {habit.done ? (
                    <Icon name="check" size={14} weight="bold" color="#FFFFFF" />
                  ) : !habit.isBoolean && habit.value > 0 ? (
                    <Text style={styles.valueText}>{habit.value}</Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
          {linkedCount > 0 ? (
            <View style={styles.linkedNote}>
              <Icon name="list" size={12} weight="regular" color={colors.textMuted} />
              <Text style={styles.linkedText}>另有 {linkedCount} 项已并入上方计划，勾任务即可同步</Text>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    section: { gap: spacing.sm },
    card: {
      borderRadius: radius.card,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: "hidden",
      ...shadows.card,
    },
    progressTrack: { height: 3, backgroundColor: colors.chartTrack },
    progressFill: { height: "100%", backgroundColor: colors.primary },
    progressDone: { backgroundColor: colors.success },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      minHeight: 58,
      paddingHorizontal: spacing.lg,
      paddingVertical: 10,
    },
    rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    rowDone: { backgroundColor: colors.successSoft },
    pressed: { opacity: 0.74 },
    iconChip: {
      width: 38,
      height: 38,
      borderRadius: radius.control,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primarySoft,
    },
    iconChipDone: { backgroundColor: colors.surfaceStrong },
    mid: { flex: 1, minWidth: 0, gap: 3 },
    title: { ...typography.callout, fontWeight: "600", color: colors.text },
    titleDone: { color: colors.textMuted },
    subRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    subtitle: { ...typography.meta, color: colors.textMuted },
    subtitleDone: { color: colors.success },
    check: {
      width: 30,
      height: 30,
      borderRadius: 15,
      borderWidth: 1.5,
      borderColor: colors.borderStrong,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    checkDone: { backgroundColor: colors.success, borderColor: colors.success },
    valueText: { ...typography.caption, fontWeight: "800", color: colors.primary },
    linkedNote: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: spacing.lg,
      paddingVertical: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surfaceMuted,
    },
    linkedText: { ...typography.meta, color: colors.textMuted, flexShrink: 1 },
    emptyCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: radius.card,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      ...shadows.card,
    },
    emptyIcon: {
      width: 38,
      height: 38,
      borderRadius: radius.control,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primarySoft,
    },
    emptyBody: { flex: 1, minWidth: 0 },
    emptyTitle: { ...typography.headline, color: colors.text },
    emptyHint: { ...typography.meta, color: colors.textMuted, marginTop: 3 },
  });
