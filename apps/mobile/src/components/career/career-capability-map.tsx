import { useMemo } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { PressableScale } from "@/components/pressable-scale";
import { Icon, ICON_SIZE } from "@/components/ui/icon";
import { useTheme } from "@/theme";
import { withAlpha } from "@/lib/chart-math";
import {
  radius,
  shadows,
  spacing,
  tabularNums,
  typography,
  type ThemeColors,
} from "@/theme/tokens";
import type { JobLearningPlan, SkillGapItem } from "@learn-workbench/shared/schemas";

import { skillCategoryLabel, type CareerCapabilityModule, type CareerDirection, type CareerStrength } from "./career-model";

/**
 * ③ 领域能力盘点（职业 → 学习闭环）。
 *
 * 与旧「技能缺口」相比，这里把岗位学习计划拆成真实学习模块：
 * - 先给结论：目标方向、匹配度、优势数、待补数、预计时长；
 * - 再给证据：优势技能 chips + 按路线图阶段分组的技能清单；
 * - 最后给动作：单个技能「加入」或整个模块「补齐本模块」，写入今日计划。
 *
 * 纯展示组件：不取数、不写库；写入动线在 use-career-screen 里统一处理。
 */
export function CareerCapabilityMap({
  direction,
  plan,
  modules,
  strengths,
  enrollingKey,
  onEnrollGap,
  onEnrollModule,
  onGoTasks,
  onOpenJob,
}: {
  direction: CareerDirection;
  plan: JobLearningPlan | null;
  modules: CareerCapabilityModule[];
  strengths: CareerStrength[];
  enrollingKey: string | null;
  onEnrollGap: (gap: SkillGapItem, key: string) => void;
  onEnrollModule: (module: CareerCapabilityModule) => void;
  onGoTasks: () => void;
  onOpenJob: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const gapCount = plan?.gaps.length ?? modules.reduce((total, module) => total + module.skills.length, 0);
  const totalHours = Math.round(plan?.totalHours ?? 0);
  const matchLabel = plan ? plan.match + "%" : "—";

  return (
    <View style={styles.card}>
      <View pointerEvents="none" style={styles.glow} />

      <View style={styles.headRow}>
        <View style={styles.headCopy}>
          <Text style={styles.kicker}>CAPABILITY MAP</Text>
          <Text style={styles.title} numberOfLines={2}>
            {direction.title}
          </Text>
          <Text style={styles.hint} numberOfLines={2}>
            {direction.hint}
          </Text>
        </View>
        <View style={styles.matchBadge}>
          <Text style={[styles.matchValue, tabularNums]}>{matchLabel}</Text>
          <Text style={styles.matchLabel}>岗位匹配</Text>
        </View>
      </View>

      {plan ? (
        <View style={styles.planBasis}>
          <Icon name="career" size={13} weight="regular" color={colors.textMuted} />
          <Text style={styles.planBasisText} numberOfLines={1}>
            {plan.job.title} · {plan.job.company}
          </Text>
          <Text style={styles.planBasisTag}>目标岗位</Text>
        </View>
      ) : null}

      <View style={styles.summaryRow}>
        <Summary label="优势" value={String(strengths.length)} tone="success" styles={styles} />
        <Summary label="待补" value={String(gapCount)} tone="warning" styles={styles} />
        <Summary label="预计" value={totalHours > 0 ? String(totalHours) : "—"} unit={totalHours > 0 ? "h" : undefined} tone="primary" styles={styles} />
      </View>

      <View style={styles.sectionHead}>
        <Text style={styles.sectionLabel}>你的优势</Text>
        <Text style={styles.sectionMeta}>{strengths.length > 0 ? "已达标 Lv3+" : "待建立画像"}</Text>
      </View>
      {strengths.length > 0 ? (
        <View style={styles.chipRow}>
          {strengths.map((item) => (
            <View key={item.key} style={styles.strengthChip}>
              <Text style={styles.strengthName} numberOfLines={1}>
                {item.label}
              </Text>
              <Text style={styles.strengthDetail}>{item.detail}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.emptyText}>该岗位还没有匹配到你的 Lv3 技能；先补一项，优势就会开始长出来。</Text>
      )}

      <View style={styles.divider} />

      <View style={styles.sectionHead}>
        <Text style={styles.sectionLabel}>按学习模块补齐</Text>
        <Text style={styles.sectionMeta}>
          {plan
            ? modules.length > 0
              ? modules.length + " 个模块" + (plan.estimatedWeeks > 0 ? " · 约 " + plan.estimatedWeeks + " 周" : " · 时长待估")
              : "暂无课程缺口"
            : "等待岗位计划"}
        </Text>
      </View>

      {modules.length > 0 ? (
        modules.map((module, index) => {
          const canEnroll = module.skills.some((skill) => skill.enrollable);
          const moduleBusy = enrollingKey === module.key;
          return (
            <View key={module.key} style={styles.module}>
              <View style={styles.moduleHead}>
                <View style={styles.moduleIndex}>
                  <Text style={styles.moduleIndexText}>{String(index + 1).padStart(2, "0")}</Text>
                </View>
                <View style={styles.moduleTitleWrap}>
                  <Text style={styles.moduleTitle} numberOfLines={2}>
                    {module.title}
                  </Text>
                  <Text style={styles.moduleMeta}>
                    {module.skills.length} 项技能
                    {module.hours > 0 ? " · 约 " + Math.round(module.hours) + "h" : " · 时长待估"}
                  </Text>
                </View>
                <PressableScale
                  haptic
                  hitSlop={6}
                  scaleTo={0.96}
                  disabled={!canEnroll || Boolean(enrollingKey)}
                  onPress={() => onEnrollModule(module)}
                  style={[styles.moduleCta, (!canEnroll || Boolean(enrollingKey)) && styles.disabled]}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canEnroll || Boolean(enrollingKey), busy: moduleBusy }}
                  accessibilityLabel={moduleBusy ? "正在补齐" + module.title : "补齐" + module.title + "模块"}
                >
                  {moduleBusy ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Icon name="plus" size={14} weight="regular" color={colors.primary} />
                  )}
                  <Text style={styles.moduleCtaText}>{moduleBusy ? "加入中" : "补齐本模块"}</Text>
                </PressableScale>
              </View>

              {module.skills.map((skill) => {
                const busy = enrollingKey === skill.key;
                const levelLabel =
                  skill.currentLevel === null || skill.currentLevel <= 0 ? "未掌握" : "Lv" + skill.currentLevel;
                const categoryLabel = skillCategoryLabel(skill.category);
                return (
                  <View key={skill.key} style={styles.skillRow}>
                    <View style={styles.skillBody}>
                      <View style={styles.skillTitleRow}>
                        <Text style={styles.skillName} numberOfLines={1}>
                          {skill.displayName}
                        </Text>
                        <Text style={styles.levelBadge}>
                          {levelLabel} → Lv{skill.targetLevel}
                        </Text>
                      </View>
                      <Text style={styles.skillMeta} numberOfLines={1}>
                        {categoryLabel ? categoryLabel + " · " : ""}
                        {skill.topicTitle ?? "暂无关联课程"}
                        {skill.hours && skill.hours > 0 ? " · 约 " + skill.hours + "h" : ""}
                      </Text>
                    </View>
                    <PressableScale
                      haptic
                      hitSlop={6}
                      scaleTo={0.94}
                      disabled={!skill.enrollable || Boolean(enrollingKey)}
                      onPress={() => onEnrollGap(skill.gap, skill.key)}
                      style={[styles.addBtn, (!skill.enrollable || Boolean(enrollingKey)) && styles.disabled]}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: !skill.enrollable || Boolean(enrollingKey), busy }}
                      accessibilityLabel={busy ? "正在加入" + skill.skill : "把" + skill.skill + "加入今日学习计划"}
                    >
                      {busy ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : (
                        <Text style={styles.addText}>{skill.enrollable ? "加入" : "暂无课"}</Text>
                      )}
                    </PressableScale>
                  </View>
                );
              })}
            </View>
          );
        })
      ) : (
        <View style={styles.emptyBox}>
          <Icon name="info" size={16} weight="regular" color={colors.textMuted} />
          <Text style={styles.emptyText}>
            {plan
              ? "这个岗位还没有可编排的课程缺口；可以先去岗位雷达挑一个匹配岗位。"
              : "登录并完善技能画像后，会按目标岗位生成模块化学习计划。"}
          </Text>
        </View>
      )}

      <View style={styles.footerRow}>
        <PressableScale
          haptic
          hitSlop={6}
          scaleTo={0.97}
          onPress={onOpenJob}
          style={styles.footerGhost}
          accessibilityRole="button"
          accessibilityLabel="查看目标岗位详情"
        >
          <Text style={styles.footerGhostText}>看目标岗位</Text>
          <Icon name="chevron" size={ICON_SIZE.sm} weight="bold" color={colors.primary} />
        </PressableScale>
        <PressableScale
          haptic
          hitSlop={6}
          scaleTo={0.97}
          onPress={onGoTasks}
          style={styles.footerPrimary}
          accessibilityRole="button"
          accessibilityLabel="去今日计划继续学习"
        >
          <Icon name="list" size={15} weight="regular" color="#FFFFFF" />
          <Text style={styles.footerPrimaryText}>去今日计划</Text>
        </PressableScale>
      </View>
    </View>
  );
}

function Summary({
  label,
  value,
  unit,
  tone,
  styles,
}: {
  label: string;
  value: string;
  unit?: string;
  tone: "success" | "warning" | "primary";
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={styles.summaryCell}>
      <View style={styles.summaryValueRow}>
        <Text
          style={[
            styles.summaryValue,
            tone === "success" ? styles.summarysuccess : tone === "warning" ? styles.summarywarning : styles.summaryprimary,
          ]}
        >
          {value}
        </Text>
        {unit ? <Text style={styles.summaryUnit}>{unit}</Text> : null}
      </View>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      position: "relative",
      overflow: "hidden",
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: radius.panel,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      ...shadows.card,
    },
    glow: {
      position: "absolute",
      top: -70,
      right: -50,
      width: 180,
      height: 180,
      borderRadius: 90,
      backgroundColor: withAlpha(colors.primary, 0.08),
    },
    headRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
    headCopy: { flex: 1, minWidth: 0, gap: 3 },
    kicker: { ...typography.eyebrow, letterSpacing: 1.2, color: colors.primary },
    title: { ...typography.title2, fontWeight: "800", color: colors.text },
    hint: { ...typography.meta, color: colors.textMuted },
    matchBadge: {
      width: 66,
      paddingVertical: spacing.xs,
      borderRadius: radius.card,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primarySoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: withAlpha(colors.primary, 0.24),
    },
    matchValue: { ...typography.title2, fontWeight: "800", color: colors.primaryStrong },
    matchLabel: { ...typography.eyebrow, color: colors.primary },
    planBasis: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
    },
    planBasisText: { ...typography.eyebrow, color: colors.textMuted, flex: 1, minWidth: 0 },
    planBasisTag: { ...typography.micro, fontWeight: "700", color: colors.textFaint },
    summaryRow: {
      flexDirection: "row",
      gap: spacing.sm,
      padding: spacing.sm,
      borderRadius: radius.card,
      backgroundColor: colors.surfaceMuted,
    },
    summaryCell: { flex: 1, alignItems: "center", gap: 2 },
    summaryValueRow: { flexDirection: "row", alignItems: "baseline", gap: 2 },
    summaryValue: { ...typography.title2, fontWeight: "800", ...tabularNums },
    summarysuccess: { color: colors.success },
    summarywarning: { color: colors.warning },
    summaryprimary: { color: colors.primary },
    summaryUnit: { ...typography.eyebrow, color: colors.textMuted },
    summaryLabel: { ...typography.eyebrow, color: colors.textMuted },
    sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
    sectionLabel: { ...typography.caption, fontWeight: "800", color: colors.text },
    sectionMeta: { ...typography.eyebrow, color: colors.textFaint },
    chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    strengthChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.successSoft,
    },
    strengthName: { ...typography.eyebrow, fontWeight: "700", color: colors.success },
    strengthDetail: { ...typography.eyebrow, color: colors.textMuted },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    module: {
      gap: spacing.sm,
      padding: spacing.sm,
      borderRadius: radius.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surfaceStrong,
    },
    moduleHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
    moduleIndex: {
      width: 26,
      height: 26,
      borderRadius: radius.sm,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primarySoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: withAlpha(colors.primary, 0.22),
    },
    moduleIndexText: { ...typography.eyebrow, fontWeight: "800", color: colors.primary, ...tabularNums },
    moduleTitleWrap: { flex: 1, minWidth: 0, gap: 1 },
    moduleTitle: { ...typography.callout, fontWeight: "800", color: colors.text },
    moduleMeta: { ...typography.eyebrow, color: colors.textMuted },
    moduleCta: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      minHeight: 34,
      paddingHorizontal: 9,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    moduleCtaText: { ...typography.eyebrow, fontWeight: "700", color: colors.primary },
    skillRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      paddingTop: spacing.xs,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    skillBody: { flex: 1, minWidth: 0, gap: 2 },
    skillTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    skillName: { ...typography.caption, fontWeight: "700", color: colors.text, flexShrink: 1 },
    levelBadge: {
      ...typography.eyebrow,
      color: colors.warning,
      backgroundColor: colors.warningSoft,
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: radius.sm,
      overflow: "hidden",
    },
    skillMeta: { ...typography.eyebrow, color: colors.textMuted },
    addBtn: {
      minWidth: 48,
      minHeight: 32,
      paddingHorizontal: 8,
      borderRadius: radius.pill,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: withAlpha(colors.primary, 0.28),
      backgroundColor: colors.primarySoft,
    },
    addText: { ...typography.eyebrow, fontWeight: "700", color: colors.primary },
    disabled: { opacity: 0.55 },
    emptyBox: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, paddingVertical: spacing.xs },
    emptyText: { ...typography.meta, color: colors.textMuted, flex: 1, minWidth: 0 },
    footerRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs },
    footerGhost: {
      flex: 1,
      minHeight: 40,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      borderRadius: radius.control,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
    },
    footerGhostText: { ...typography.caption, fontWeight: "700", color: colors.primary },
    footerPrimary: {
      flex: 1,
      minHeight: 40,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      borderRadius: radius.control,
      backgroundColor: colors.primary,
    },
    footerPrimaryText: { ...typography.caption, fontWeight: "700", color: "#FFFFFF" },
  });
