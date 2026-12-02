import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import Animated from "react-native-reanimated";
import type { Ionicons } from "@expo/vector-icons";
import { todayISOInZone } from "@learn-workbench/shared/domains";
import { PressableScale } from "@/components/pressable-scale";
import { ScreenHeaderLargeTitle, ScreenHeaderStickyBar, useLargeTitleHeader } from "@/components/screen-header";
import { ThemedIcon } from "@/components/themed-icon";
import { InlineToast, TOAST_DEFAULT_LIFE_MS, type ToastKind } from "@/components/toast";
import { SectionTitle } from "@/components/v2/section-title";
import {
  fetchCardStatsBoard,
  loadCachedStatsBoard,
  type Exam408CardStatsBoard,
} from "@/lib/exam-408-cards";
import {
  EXAM408_LOOP_DAILY_CARDS,
  exam408LoopHref,
  exam408LoopSnapshot,
  type Exam408LoopTarget,
} from "@/lib/exam-408-learning-loop";
import { fetchPaperAttempts, loadPaperHistory, type PaperAttemptRecord } from "@/lib/paper-history";
import {
  autoLoopDone,
  emptyLoopProgress,
  loadLoopProgress,
  loopDoneCount,
  mergeLoopDone,
  nextLoopStep,
  saveLoopProgress,
  toggleLoopStep,
  type Exam408LoopProgress,
  type Exam408LoopStepKey,
} from "@/lib/exam-408-loop-progress";
import {
  errorCauseTotal,
  loadErrorCauseRecords,
  summarizeErrorCauses,
  type Exam408ErrorCauseRecord,
} from "@/lib/exam-408-error-causes";
import { useTabBarSpace } from "@/lib/use-tab-bar-space";
import { useAppStore } from "@/store/app-store";
import { useTheme } from "@/theme";
import { radius, shadows, spacing, tabularNums, typography, type ThemeColors } from "@/theme/tokens";

/**
 * 408 学习闭环（v2.9.3）。
 *
 * 设计取舍：
 * - 用户缺的不是更多内容，而是“今天先做什么、做完怎么算过”。本页把主流学习法压缩成
 *   每天 60 分钟的四步：预习 → 基础练 → 错因复盘 → 间隔复习。
 * - 顶部路径完全由真实刷卡 board / 套卷记录生成，不做演示数据；加载失败时只显示
 *   可执行的学习法，不伪造数字。
 * - 每一步都能进入现成工具，避免“看完方法论还要自己找入口”。
 */

const DAILY_STEPS: {
  key: string;
  step: string;
  title: string;
  time: string;
  detail: string;
  done: string;
  icon: keyof typeof Ionicons.glyphMap;
  target: Exam408LoopTarget;
  tone: "primary" | "accent" | "danger" | "success";
}[] = [
  {
    key: "preview",
    step: "01",
    title: "预习",
    time: "15 分钟",
    detail: "先看标题、目录和本章目标；用自己的话写下 3 个关键词和 1 个疑问，不追求一次记住。",
    done: "完成标准：能说出这一节在解决什么问题",
    icon: "book-outline",
    target: "study",
    tone: "primary",
  },
  {
    key: "practice",
    step: "02",
    title: "基础练",
    time: "25 分钟",
    detail: `先做 ${EXAM408_LOOP_DAILY_CARDS} 张刷卡（每日目标，一轮队列最多 20 张），再做 10 道分章题。先不限时，每题做完立刻看解析。`,
    done: "完成标准：10 张卡 + 10 道题，错题标出并归因",
    icon: "create-outline",
    target: "drill",
    tone: "accent",
  },
  {
    key: "review",
    step: "03",
    title: "错因复盘",
    time: "10 分钟",
    detail: "把错题归到概念、记忆、计算、审题四类；每题只写一句真正的原因，不再抄一遍答案。",
    done: "完成标准：每道错题都有一个明确错因",
    icon: "search-outline",
    target: "mistake",
    tone: "danger",
  },
  {
    key: "recall",
    step: "04",
    title: "间隔复习",
    time: "10 分钟",
    detail: "睡前重看今天的错因；第二天先清到期卡，再学新内容。记忆靠“按时再见”，不是靠一次背很久。",
    done: "完成标准：到期卡清零，或完成今日上限",
    icon: "repeat-outline",
    target: "drill",
    tone: "success",
  },
];

const ERROR_KINDS = [
  { key: "concept", title: "概念不清", action: "回精读补定义、边界和反例", tone: "primary" as const },
  { key: "memory", title: "记忆遗漏", action: "刷卡后隔天再回忆，不连续硬背", tone: "success" as const },
  { key: "calc", title: "计算失误", action: "限时重算一次，把每一步写出来", tone: "accent" as const },
  { key: "read", title: "审题偏差", action: "圈出限制词、问法和单位，再选答案", tone: "danger" as const },
];

const METHOD_PRINCIPLES = [
  { title: "主动回忆", text: "先闭卷说，再看答案" },
  { title: "间隔重复", text: "到期先清，不搞突击" },
  { title: "交错练习", text: "四科轮换，避免假熟练" },
  { title: "费曼输出", text: "用一句话讲给别人听" },
];

type LoopTone = "primary" | "accent" | "danger" | "success" | "warning";

export default function Exam408MethodScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const header = useLargeTitleHeader();
  const tabBarSpace = useTabBarSpace();
  const tasks = useAppStore((s) => s.tasks);
  const addTask = useAppStore((s) => s.addTask);
  const [board, setBoard] = useState<Exam408CardStatsBoard | null>(null);
  const [attempts, setAttempts] = useState<PaperAttemptRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ message: string; kind: ToastKind } | null>(null);
  const [progress, setProgress] = useState<Exam408LoopProgress>(() => emptyLoopProgress(todayISOInZone()));
  const [errorRecords, setErrorRecords] = useState<Exam408ErrorCauseRecord[]>([]);

  const load = useCallback(async () => {
    const today = todayISOInZone();
    const [boardResult, paperResult, localProgress, causes] = await Promise.all([
      fetchCardStatsBoard().catch(() => ({ board: null })),
      fetchPaperAttempts().catch(() => ({ attempts: [] as PaperAttemptRecord[] })),
      loadLoopProgress(today).catch(() => emptyLoopProgress(today)),
      loadErrorCauseRecords().catch(() => [] as Exam408ErrorCauseRecord[]),
    ]);
    setProgress(localProgress);
    setErrorRecords(causes);
    if (boardResult.board) {
      setBoard(boardResult.board);
    } else {
      const cached = await loadCachedStatsBoard().catch(() => null);
      setBoard(cached);
    }
    if (paperResult.attempts.length > 0) {
      setAttempts(paperResult.attempts);
    } else {
      const local = await loadPaperHistory().catch(() => [] as PaperAttemptRecord[]);
      setAttempts(local);
    }
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_DEFAULT_LIFE_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const loop = useMemo(() => exam408LoopSnapshot({ board, attempts }), [board, attempts]);
  const nextHref = exam408LoopHref(loop.next.target);

  const today = todayISOInZone();
  const autoDone = useMemo(() => autoLoopDone(board, EXAM408_LOOP_DAILY_CARDS), [board]);
  const doneMap = useMemo(() => mergeLoopDone(progress, autoDone), [progress, autoDone]);
  const doneCount = loopDoneCount(doneMap);
  const firstOpenStep = nextLoopStep(doneMap);
  const causeSummary = useMemo(() => summarizeErrorCauses(errorRecords, today), [errorRecords, today]);
  const causeTotal = errorCauseTotal(errorRecords, today);
  const causeMax = Math.max(1, ...causeSummary.map((row) => row.count));

  /** 勾选今日四步之一；跨天时先归零再把今天的勾写回本机 */
  const toggleStep = (step: Exam408LoopStepKey) => {
    const base = progress.date === today ? progress : emptyLoopProgress(today);
    const next = toggleLoopStep(base, step);
    setProgress(next);
    void saveLoopProgress(next);
    const meta = DAILY_STEPS.find((item) => item.key === step);
    setToast({
      message: next.done[step] ? `已完成：${meta?.title ?? "本步"}` : `已取消：${meta?.title ?? "本步"}`,
      kind: "info",
    });
  };

  const go = (target: Exam408LoopTarget) => {
    router.push(exam408LoopHref(target) as never);
  };

  const addLoopToToday = () => {
    const title = "408 学习闭环 · 精读 1 节 + 刷卡 10 张 + 错题复盘";
    const today = todayISOInZone();
    const exists = tasks.some((task) => task.taskDate === today && task.title === title && !task.done);
    if (exists) {
      setToast({ message: "今日计划里已经有这条学习闭环", kind: "info" });
      return;
    }
    addTask(title, "study");
    setToast({ message: "已加入今日计划", kind: "success" });
  };

  const weakest = loop.weakestSubject;

  return (
    <View style={styles.root}>
      <ScreenHeaderStickyBar title="408 学习法" scrollY={header.scrollY} backTo="/exam-408" />
      <Animated.ScrollView
        onScroll={header.onScroll}
        scrollEventThrottle={16}
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarSpace + spacing["2xl"] }]}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeaderLargeTitle
          title="408 学习闭环"
          subtitle="不追求一次学完，只追求每一步都留下可复习的痕迹"
        />

        <View style={styles.loopHero}>
          <View pointerEvents="none" style={styles.heroOrbA} />
          <View pointerEvents="none" style={styles.heroOrbB} />
          <View style={styles.heroTop}>
            <View style={styles.heroIcon}>
              <ThemedIcon name="compass-outline" size={22} color={colors.primary} />
            </View>
            <View style={styles.heroBody}>
              <Text style={styles.heroKicker}>408 · STUDY LOOP</Text>
              <Text style={styles.heroTitle}>读懂 → 做对 → 找到错因 → 按时再见</Text>
            </View>
          </View>
          <View style={styles.loopRail}>
            {DAILY_STEPS.map((step) => (
              <View key={step.key} style={styles.loopStep}>
                <View style={[styles.loopDot, { backgroundColor: toneOf(colors, step.tone).soft }]}>
                  <Text style={[styles.loopDotText, { color: toneOf(colors, step.tone).color }]}>
                    {step.step}
                  </Text>
                </View>
                <Text style={styles.loopStepText}>{step.title}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.nextCard}>
          <View style={styles.nextHead}>
            <Text style={styles.nextKicker}>TODAY · 下一步</Text>
            <Text style={styles.nextStatus}>{loading ? "读取中" : loop.next.key === "preview" ? "先启动" : "按数据推荐"}</Text>
          </View>
          <Text style={styles.nextTitle}>{loading ? "正在生成今日学习路径…" : loop.next.title}</Text>
          <Text style={styles.nextReason}>
            {loading ? "先加载真实刷卡与套卷记录；加载失败时也不会伪造统计。" : loop.next.reason}
          </Text>

          <View style={styles.metricRow}>
            <PlanMetric label="到期卡" value={loading ? "—" : String(loop.due)} styles={styles} />
            <PlanMetric
              label="今日刷卡"
              value={loading ? "—" : `${loop.todayDone}/${EXAM408_LOOP_DAILY_CARDS}`}
              styles={styles}
            />
            <PlanMetric label="今日正确率" value={formatPercent(loop.accuracy)} styles={styles} />
            <PlanMetric label="最近套卷" value={formatPaperGap(loop.daysSincePaper)} styles={styles} />
          </View>

          <PressableScale
            haptic
            scaleTo={0.985}
            onPress={() => router.push(nextHref as never)}
            style={styles.nextCta}
            accessibilityRole="button"
            accessibilityLabel={loop.next.cta}
          >
            <Text style={styles.nextCtaText}>{loop.next.cta}</Text>
            <ThemedIcon name="arrow-forward" size={16} color="#FFFFFF" />
          </PressableScale>

          <View style={styles.nextSecondaryRow}>
            <PressableScale
              haptic
              scaleTo={0.985}
              onPress={addLoopToToday}
              style={styles.secondaryButton}
              accessibilityRole="button"
              accessibilityLabel="把今日 408 学习闭环加入今日计划"
            >
              <ThemedIcon name="add-circle-outline" size={16} color={colors.primary} />
              <Text style={styles.secondaryText}>加入今日计划</Text>
            </PressableScale>
            <PressableScale
              haptic
              scaleTo={0.985}
              onPress={() => router.push("/tasks" as never)}
              style={styles.secondaryButton}
              accessibilityRole="button"
              accessibilityLabel="打开今日任务"
            >
              <ThemedIcon name="checkmark-done-outline" size={16} color={colors.textSecondary} />
              <Text style={styles.secondaryText}>看今日任务</Text>
            </PressableScale>
          </View>

          {weakest ? (
            <PressableScale
              haptic
              scaleTo={0.985}
              onPress={() => router.push(`/exam-408-drill?subject=${encodeURIComponent(weakest.key)}` as never)}
              style={styles.weaknessRow}
              accessibilityRole="button"
              accessibilityLabel={`补强相对薄弱科目 ${weakest.title}`}
            >
              <View style={styles.weaknessIcon}>
                <ThemedIcon name="analytics-outline" size={17} color={colors.warning} />
              </View>
              <View style={styles.weaknessBody}>
                <Text style={styles.weaknessKicker}>相对薄弱</Text>
                <Text style={styles.weaknessText} numberOfLines={1}>
                  {weakest.title} · 到期 {weakest.due} 张 · 正确率 {formatPercent(weakest.accuracy)}
                </Text>
              </View>
              <ThemedIcon name="chevron-forward" size={16} color={colors.textFaint} />
            </PressableScale>
          ) : (
            <Text style={styles.weaknessEmpty}>完成一次刷卡后，这里会显示最需要补强的科目。</Text>
          )}
        </View>
        <SectionTitle
          title="今日四步"
          right={<Text style={styles.sectionRight}>已完成 {doneCount}/4</Text>}
        />
        <View style={styles.loopTrack}>
          <View style={[styles.loopTrackFill, { width: `${doneCount * 25}%` }]} />
        </View>
        <Text style={styles.loopTrackHint}>
          {doneCount === 4
            ? "今天的四步都完成了。睡前用一句话复述今天最大的收获，明天先清到期卡。"
            : firstOpenStep
              ? `下一步：${DAILY_STEPS.find((item) => item.key === firstOpenStep)?.title ?? "继续"}。做完点右侧圆圈勾选，系统也会按真实刷卡数据自动打勾。`
              : "按顺序完成四步即可。"}
        </Text>
        <View style={styles.stepList}>
          {DAILY_STEPS.map((step) => {
            const tone = toneOf(colors, step.tone);
            const stepKey = step.key as Exam408LoopStepKey;
            const done = doneMap[stepKey];
            const isNext = !done && firstOpenStep === stepKey;
            return (
              <View key={step.key} style={[styles.stepCard, done && styles.stepCardDone, isNext && styles.stepCardNext]}>
                <PressableScale
                  haptic
                  scaleTo={0.99}
                  onPress={() => go(step.target)}
                  style={styles.stepMain}
                  accessibilityRole="button"
                  accessibilityLabel={`第 ${step.step} 步 ${step.title}，${step.time}${done ? "，已完成" : ""}`}
                >
                  <View style={[styles.stepNumber, { backgroundColor: tone.soft }]}>
                    <Text style={[styles.stepNumberText, { color: tone.color }]}>{step.step}</Text>
                  </View>
                  <View style={styles.stepBody}>
                    <View style={styles.stepTitleRow}>
                      <Text style={styles.stepTitle}>{step.title}</Text>
                      <View style={[styles.stepStatus, { backgroundColor: done ? colors.successSoft : isNext ? tone.soft : colors.surfaceMuted }]}>
                        <Text style={[styles.stepStatusText, { color: done ? colors.success : isNext ? tone.color : colors.textFaint }]}>
                          {done ? "已完成" : isNext ? "进行中" : step.time}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.stepDetail}>{step.detail}</Text>
                    <View style={styles.stepDoneRow}>
                      <ThemedIcon name="checkmark-circle-outline" size={13} color={tone.color} />
                      <Text style={[styles.stepDone, { color: tone.color }]}>{step.done}</Text>
                    </View>
                  </View>
                </PressableScale>
                <PressableScale
                  haptic
                  scaleTo={0.9}
                  onPress={() => toggleStep(stepKey)}
                  style={[styles.stepCheck, done && { backgroundColor: colors.success, borderColor: colors.success }]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: done }}
                  accessibilityLabel={done ? `取消完成 ${step.title}` : `标记完成 ${step.title}`}
                >
                  <ThemedIcon name={done ? "checkmark" : "ellipse-outline"} size={done ? 18 : 20} color={done ? "#FFFFFF" : colors.textFaint} />
                </PressableScale>
              </View>
            );
          })}
        </View>

        <SectionTitle
          title="今日错因"
          right={<Text style={styles.sectionRight}>{causeTotal > 0 ? `已记录 ${causeTotal} 道` : "还没记录"}</Text>}
        />
        <View style={styles.causeCard}>
          {causeSummary.map((row) => (
            <View key={row.key} style={styles.causeRow}>
              <Text style={styles.causeLabel}>{row.label}</Text>
              <View style={styles.causeTrack}>
                <View
                  style={[
                    styles.causeFill,
                    { width: `${Math.round((row.count / causeMax) * 100)}%`, backgroundColor: row.count > 0 ? colors.primary : "transparent" },
                  ]}
                />
              </View>
              <Text style={[styles.causeCount, tabularNums]}>{row.count}</Text>
            </View>
          ))}
          <Text style={styles.causeHint}>
            刷卡时评「忘记 / 模糊」会就地弹出四类错因；这里统计今天每一类各有多少道。
          </Text>
          <PressableScale
            haptic
            scaleTo={0.985}
            onPress={() => go("mistake")}
            style={styles.causeAction}
            accessibilityRole="button"
            accessibilityLabel="去易错本按错因重做"
          >
            <Text style={styles.causeActionText}>{causeTotal > 0 ? "去易错本按错因重做" : "去易错本开始归因"}</Text>
            <ThemedIcon name="arrow-forward" size={15} color={colors.primary} />
          </PressableScale>
        </View>
        <SectionTitle title="错题只分四类" right={<Text style={styles.sectionRight}>先归因，再补强</Text>} />
        <View style={styles.errorGrid}>
          {ERROR_KINDS.map((item) => {
            const tone = toneOf(colors, item.tone);
            return (
              <View key={item.key} style={[styles.errorCard, { borderColor: tone.color + "2A" }]}>
                <View style={[styles.errorDot, { backgroundColor: tone.soft }]}>
                  <ThemedIcon name="alert-circle-outline" size={15} color={tone.color} />
                </View>
                <Text style={styles.errorTitle}>{item.title}</Text>
                <Text style={styles.errorAction}>{item.action}</Text>
              </View>
            );
          })}
        </View>

        <SectionTitle title="每周只加两项" right={<Text style={styles.sectionRight}>校准真实水平</Text>} />
        <View style={styles.weekCard}>
          <WeekRow
            day="周六"
            time="180 分钟"
            title="限时整套真题"
            detail="按考试时间完成一套，不查答案；先暴露时间分配和跨章失分。"
            styles={styles}
            colors={colors}
          />
          <View style={styles.weekDivider} />
          <WeekRow
            day="周日"
            time="60 分钟"
            title="错题回炉"
            detail="只重做错题和蒙对的题，重写错因；再把高频错点加入下周刷卡。"
            styles={styles}
            colors={colors}
          />
          <View style={styles.weekActions}>
            <PressableScale
              haptic
              scaleTo={0.98}
              onPress={() => go("papers")}
              style={styles.weekPrimary}
              accessibilityRole="button"
              accessibilityLabel="打开历年真题"
            >
              <Text style={styles.weekPrimaryText}>去历年真题</Text>
              <ThemedIcon name="arrow-forward" size={15} color="#FFFFFF" />
            </PressableScale>
            <PressableScale
              haptic
              scaleTo={0.98}
              onPress={() => go("history")}
              style={styles.weekSecondary}
              accessibilityRole="button"
              accessibilityLabel="查看套卷历史成绩"
            >
              <Text style={styles.weekSecondaryText}>看历史成绩</Text>
            </PressableScale>
          </View>
        </View>

        <SectionTitle title="为什么这样学" />
        <View style={styles.principleGrid}>
          {METHOD_PRINCIPLES.map((item) => (
            <View key={item.title} style={styles.principleCard}>
              <Text style={styles.principleTitle}>{item.title}</Text>
              <Text style={styles.principleText}>{item.text}</Text>
            </View>
          ))}
        </View>

        <View style={styles.footerNote}>
          <ThemedIcon name="information-circle-outline" size={16} color={colors.primary} />
          <Text style={styles.footerText}>
            学习法不替代你的计划：有到期卡先清到期卡；没有记录时从精读开始。所有数字都来自当前账号的真实学习记录。
          </Text>
        </View>
      </Animated.ScrollView>

      {toast ? (
        <View pointerEvents="none" style={styles.toastWrap}>
          <InlineToast message={toast.message} kind={toast.kind} />
        </View>
      ) : null}
    </View>
  );
}

function PlanMetric({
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
      <Text style={[styles.metricValue, tabularNums]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.metricLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function WeekRow({
  day,
  time,
  title,
  detail,
  styles,
  colors,
}: {
  day: string;
  time: string;
  title: string;
  detail: string;
  styles: ReturnType<typeof makeStyles>;
  colors: ThemeColors;
}) {
  return (
    <View style={styles.weekRow}>
      <View style={styles.weekDay}>
        <Text style={styles.weekDayText}>{day}</Text>
        <Text style={styles.weekTime}>{time}</Text>
      </View>
      <View style={styles.weekBody}>
        <Text style={styles.weekTitle}>{title}</Text>
        <Text style={styles.weekDetail}>{detail}</Text>
      </View>
      <ThemedIcon name="calendar-outline" size={18} color={colors.textFaint} />
    </View>
  );
}

function formatPercent(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}

function formatPaperGap(days: number | null): string {
  if (days === null) return "未做";
  if (days === 0) return "今天";
  return `${days} 天前`;
}

function toneOf(colors: ThemeColors, tone: LoopTone): { color: string; soft: string } {
  switch (tone) {
    case "accent":
      return { color: colors.accentStrong, soft: colors.accentSoft };
    case "danger":
      return { color: colors.danger, soft: colors.dangerSoft };
    case "success":
      return { color: colors.success, soft: colors.successSoft };
    case "warning":
      return { color: colors.warning, soft: colors.warningSoft };
    case "primary":
    default:
      return { color: colors.primary, soft: colors.primarySoft };
  }
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1 },
    scroll: { flex: 1 },
    content: { paddingHorizontal: spacing.lg, gap: spacing.md },
    loopHero: {
      overflow: "hidden",
      gap: spacing.md,
      borderRadius: radius.panel,
      padding: spacing.lg,
      backgroundColor: colors.surfaceStrong,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: colors.border,
      ...shadows.card,
    },
    heroOrbA: {
      position: "absolute",
      width: 180,
      height: 180,
      borderRadius: 90,
      top: -96,
      right: -62,
      backgroundColor: colors.primarySoft,
      opacity: 0.75,
    },
    heroOrbB: {
      position: "absolute",
      width: 120,
      height: 120,
      borderRadius: 60,
      bottom: -78,
      left: -48,
      backgroundColor: colors.accentSoft,
      opacity: 0.55,
    },
    heroTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
    heroIcon: {
      width: 46,
      height: 46,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primarySoft,
    },
    heroBody: { flex: 1, gap: 2 },
    heroKicker: { ...typography.eyebrow, color: colors.primary, letterSpacing: 0.8 },
    heroTitle: { ...typography.headline, color: colors.text },
    loopRail: { flexDirection: "row", gap: 6 },
    loopStep: { flex: 1, alignItems: "center", gap: 5 },
    loopDot: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center" },
    loopDotText: { ...typography.micro, fontWeight: "900", ...tabularNums },
    loopStepText: { ...typography.micro, color: colors.textSecondary, textAlign: "center" },
    nextCard: {
      gap: spacing.sm,
      borderRadius: radius.panel,
      padding: spacing.lg,
      backgroundColor: colors.surfaceStrong,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: colors.borderStrong,
      ...shadows.card,
    },
    nextHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
    nextKicker: { ...typography.eyebrow, color: colors.primary, letterSpacing: 0.8 },
    nextStatus: { ...typography.micro, color: colors.textMuted },
    nextTitle: { ...typography.hero, color: colors.text },
    nextReason: { ...typography.callout, color: colors.textSecondary, lineHeight: 21 },
    metricRow: {
      flexDirection: "row",
      borderRadius: radius.control,
      paddingVertical: spacing.sm,
      backgroundColor: colors.surfaceMuted,
    },
    metric: { flex: 1, alignItems: "center", gap: 2, paddingHorizontal: 2 },
    metricValue: { ...typography.callout, fontWeight: "800", color: colors.text },
    metricLabel: { ...typography.eyebrow, color: colors.textMuted, textAlign: "center" },
    nextCta: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      borderRadius: radius.control,
      backgroundColor: colors.primary,
    },
    nextCtaText: { ...typography.callout, fontWeight: "800", color: "#FFFFFF" },
    nextSecondaryRow: { flexDirection: "row", gap: spacing.sm },
    secondaryButton: {
      flex: 1,
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.control,
      backgroundColor: colors.surfaceMuted,
    },
    secondaryText: { ...typography.caption, fontWeight: "700", color: colors.textSecondary },
    weaknessRow: {
      minHeight: 56,
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth * 2,
      borderTopColor: colors.border,
    },
    weaknessIcon: {
      width: 34,
      height: 34,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.warningSoft,
    },
    weaknessBody: { flex: 1, gap: 2 },
    weaknessKicker: { ...typography.eyebrow, color: colors.warning },
    weaknessText: { ...typography.caption, color: colors.textSecondary },
    weaknessEmpty: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },
    sectionRight: { ...typography.meta, color: colors.textMuted },
    stepList: { gap: spacing.sm },
    stepCard: {
      minHeight: 84,
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      borderRadius: radius.card,
      padding: spacing.md,
      backgroundColor: colors.surfaceStrong,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: colors.border,
    },
    stepNumber: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
    stepNumberText: { ...typography.caption, fontWeight: "900", ...tabularNums },
    stepBody: { flex: 1, gap: 3 },
    stepTitleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
    stepTitle: { ...typography.headline, color: colors.text, flex: 1 },
    stepTime: { ...typography.micro, fontWeight: "700", color: colors.textMuted },
    stepDetail: { ...typography.caption, color: colors.textSecondary, lineHeight: 18 },
    stepDoneRow: { flexDirection: "row", alignItems: "center", gap: 4, paddingTop: 2 },
    stepDone: { ...typography.micro, fontWeight: "700", flex: 1, lineHeight: 15 },
    stepMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md },
    stepCardDone: { backgroundColor: colors.surfaceMuted },
    stepCardNext: { borderColor: colors.primary },
    stepStatus: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
    stepStatusText: { ...typography.micro, fontWeight: "800" },
    stepCheck: {
      width: 44,
      height: 44,
      borderRadius: radius.pill,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: colors.borderStrong,
    },
    loopTrack: {
      height: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.chartTrack,
      overflow: "hidden",
      marginTop: spacing.xs,
    },
    loopTrackFill: { height: 6, borderRadius: radius.pill, backgroundColor: colors.primary },
    loopTrackHint: { ...typography.micro, color: colors.textMuted, lineHeight: 16, marginTop: spacing.xs, marginBottom: spacing.sm },
    causeCard: {
      gap: spacing.sm,
      borderRadius: radius.card,
      padding: spacing.md,
      backgroundColor: colors.surfaceStrong,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: colors.border,
    },
    causeRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
    causeLabel: { ...typography.caption, color: colors.textSecondary, width: 68 },
    causeTrack: { flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: colors.chartTrack, overflow: "hidden" },
    causeFill: { height: 6, borderRadius: radius.pill },
    causeCount: { ...typography.caption, fontWeight: "800", color: colors.text, width: 26, textAlign: "right" },
    causeHint: { ...typography.micro, color: colors.textMuted, lineHeight: 15 },
    causeAction: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minHeight: 44,
      borderRadius: radius.control,
      backgroundColor: colors.primarySoft,
    },
    causeActionText: { ...typography.caption, fontWeight: "800", color: colors.primary },
    errorGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
    errorCard: {
      width: "48%",
      minHeight: 112,
      gap: 5,
      borderRadius: radius.card,
      padding: spacing.md,
      backgroundColor: colors.surfaceStrong,
      borderWidth: StyleSheet.hairlineWidth * 2,
    },
    errorDot: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center" },
    errorTitle: { ...typography.callout, fontWeight: "800", color: colors.text },
    errorAction: { ...typography.micro, color: colors.textMuted, lineHeight: 15 },
    weekCard: {
      gap: spacing.md,
      borderRadius: radius.card,
      padding: spacing.lg,
      backgroundColor: colors.surfaceStrong,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: colors.border,
      ...shadows.card,
    },
    weekRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
    weekDay: { width: 58, gap: 2 },
    weekDayText: { ...typography.callout, fontWeight: "800", color: colors.primary },
    weekTime: { ...typography.micro, color: colors.textMuted },
    weekBody: { flex: 1, gap: 3 },
    weekTitle: { ...typography.callout, fontWeight: "800", color: colors.text },
    weekDetail: { ...typography.caption, color: colors.textSecondary, lineHeight: 18 },
    weekDivider: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.border },
    weekActions: { flexDirection: "row", gap: spacing.sm },
    weekPrimary: {
      flex: 1,
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      borderRadius: radius.control,
      backgroundColor: colors.primary,
    },
    weekPrimaryText: { ...typography.caption, fontWeight: "800", color: "#FFFFFF" },
    weekSecondary: {
      flex: 1,
      minHeight: 44,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.control,
      backgroundColor: colors.surfaceMuted,
    },
    weekSecondaryText: { ...typography.caption, fontWeight: "700", color: colors.textSecondary },
    principleGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
    principleCard: {
      width: "48%",
      minHeight: 72,
      gap: 3,
      borderRadius: radius.control,
      padding: spacing.md,
      backgroundColor: colors.surfaceMuted,
    },
    principleTitle: { ...typography.caption, fontWeight: "800", color: colors.text },
    principleText: { ...typography.micro, color: colors.textMuted, lineHeight: 15 },
    footerNote: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: spacing.sm,
      paddingTop: spacing.sm,
    },
    footerText: { ...typography.micro, color: colors.textMuted, flex: 1, lineHeight: 16 },
    toastWrap: { position: "absolute", left: spacing.lg, right: spacing.lg, bottom: spacing["2xl"] },
  });
