import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { PressableScale } from "@/components/pressable-scale";
import { Icon } from "@/components/ui/icon";
import { withAlpha } from "@/lib/chart-math";
import { useTheme } from "@/theme";
import { radius, shadows, spacing, tabularNums, typography, type ThemeColors } from "@/theme/tokens";

/**
 * 岗位卡组主入口（v2.9.1 视觉升级）。
 *
 * 旧版是「区块标题 + 一行小卡」：信息密度低、点击欲望弱，和岗位卡组这个
 * 职业页最核心的动作不匹配。新版直接做成页面里的第二张主卡：
 * - 顶部：JOB DECK kicker + 待看数量；
 * - 中间：一句话价值主张 + 三张叠放的岗位卡；
 * - 底部：待看 / 已收藏 / 方向匹配 三个真实指标 + 主 CTA。
 * 整个卡面可点，进入 /job-deck。
 */
export function CareerDeckIntro({
  pending,
  saved,
  fitScore,
}: {
  pending: number;
  saved: number | null;
  fitScore: number | null;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const pendingLabel = pending > 0 ? `${pending} 个待看` : "岗位库待更新";

  return (
    <PressableScale
      haptic
      hitSlop={4}
      scaleTo={0.992}
      onPress={() => router.push("/job-deck" as never)}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`打开岗位卡组，${pendingLabel}，开始滑动选岗`}
    >
      <View pointerEvents="none" style={[styles.glowAccent, { backgroundColor: colors.accentSoft }]} />
      <View pointerEvents="none" style={[styles.glowPrimary, { backgroundColor: colors.primarySoft }]} />

      <View style={styles.headRow}>
        <View style={styles.kickerRow}>
          <View style={[styles.kickerDot, { backgroundColor: colors.accent }]} />
          <Text style={styles.kicker}>JOB DECK · 岗位卡组</Text>
        </View>
        <View style={[styles.countPill, { backgroundColor: colors.surfaceMuted }]}>
          <Text style={[styles.countText, { color: colors.textSecondary }]}>{pendingLabel}</Text>
        </View>
      </View>

      <View style={styles.heroRow}>
        <View style={styles.copy}>
          <Text style={styles.title} numberOfLines={2}>
            先筛岗，再投递
          </Text>
          <Text style={styles.sub} numberOfLines={2}>
            3 分钟过一遍岗位卡，收藏、投递、跳过都由你决定。
          </Text>
        </View>

        <View style={styles.stack} pointerEvents="none">
          <View style={[styles.miniCard, styles.miniBack2, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]} />
          <View style={[styles.miniCard, styles.miniBack1, { backgroundColor: colors.surface, borderColor: colors.border }]} />
          <View style={[styles.miniCard, styles.miniFront, { backgroundColor: colors.primarySoft, borderColor: withAlpha(colors.primary, 0.24) }]}>
            <Icon name="career" size={22} weight="fill" color={colors.primary} />
            <View style={[styles.miniLine, { backgroundColor: withAlpha(colors.primary, 0.28) }]} />
            <View style={[styles.miniLineShort, { backgroundColor: withAlpha(colors.primary, 0.18) }]} />
          </View>
        </View>
      </View>

      <View style={[styles.statsRow, { borderTopColor: colors.border }]}>
        <DeckStat label="待看岗位" value={String(pending)} styles={styles} tone={colors.text} />
        <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
        <DeckStat label="已收藏" value={saved === null ? "—" : String(saved)} styles={styles} tone={colors.text} />
        <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
        <DeckStat
          label="方向匹配"
          value={fitScore === null ? "—" : String(fitScore)}
          unit={fitScore === null ? undefined : "%"}
          styles={styles}
          tone={colors.accentStrong}
        />
      </View>

      <View style={[styles.cta, { backgroundColor: colors.text }]}>
        <Text style={[styles.ctaText, { color: colors.surface }]}>开始滑动选岗</Text>
        <View style={[styles.ctaArrow, { backgroundColor: colors.accent }]}>
          <Icon name="chevron" size={14} weight="bold" color={colors.focusCanvas} />
        </View>
      </View>
    </PressableScale>
  );
}

function DeckStat({
  label,
  value,
  unit,
  tone,
  styles,
}: {
  label: string;
  value: string;
  unit?: string;
  tone: string;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={styles.stat}>
      <View style={styles.statValueRow}>
        <Text style={[styles.statValue, { color: tone }]}>{value}</Text>
        {unit ? <Text style={styles.statUnit}>{unit}</Text> : null}
      </View>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      borderRadius: radius.panel,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.md,
      overflow: "hidden",
      ...shadows.card,
    },
    glowAccent: { position: "absolute", top: -74, right: -52, width: 190, height: 190, borderRadius: 95, opacity: 0.7 },
    glowPrimary: { position: "absolute", bottom: -96, left: -64, width: 200, height: 200, borderRadius: 100, opacity: 0.5 },
    headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
    kickerRow: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
    kickerDot: { width: 6, height: 6, borderRadius: 3 },
    kicker: { ...typography.eyebrow, fontWeight: "800", letterSpacing: 1.2, color: colors.accentStrong },
    countPill: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4 },
    countText: { ...typography.micro, fontWeight: "700" },
    heroRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.sm },
    copy: { flex: 1, minWidth: 0 },
    title: { ...typography.title2, fontWeight: "800", color: colors.text, letterSpacing: -0.3 },
    sub: { ...typography.meta, color: colors.textMuted, marginTop: 5, lineHeight: 18 },
    stack: { width: 96, height: 96, justifyContent: "center", alignItems: "flex-end" },
    miniCard: { position: "absolute", width: 58, height: 78, borderRadius: radius.control, borderWidth: 1, padding: 8 },
    miniBack2: { right: 32, top: 2, transform: [{ rotate: "-12deg" }], opacity: 0.7 },
    miniBack1: { right: 18, top: 6, transform: [{ rotate: "-5deg" }], opacity: 0.9 },
    miniFront: { right: 0, top: 10, alignItems: "flex-start", justifyContent: "center", gap: 5 },
    miniLine: { width: 28, height: 4, borderRadius: 2 },
    miniLineShort: { width: 18, height: 4, borderRadius: 2 },
    statsRow: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: spacing.md,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
    stat: { flex: 1, alignItems: "center", gap: 2 },
    statValueRow: { flexDirection: "row", alignItems: "baseline", gap: 1 },
    statValue: { ...typography.title2, fontWeight: "800", ...tabularNums },
    statUnit: { ...typography.micro, fontWeight: "700", color: colors.textMuted },
    statLabel: { ...typography.eyebrow, color: colors.textMuted },
    statDivider: { width: StyleSheet.hairlineWidth, height: 24 },
    cta: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: spacing.md,
      minHeight: 46,
      paddingLeft: spacing.lg,
      paddingRight: 6,
      borderRadius: radius.control,
    },
    ctaText: { ...typography.callout, fontWeight: "700" },
    ctaArrow: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  });
