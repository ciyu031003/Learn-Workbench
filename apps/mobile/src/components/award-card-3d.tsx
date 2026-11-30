import { useEffect, useMemo } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useReducedMotion } from "@/lib/motion";
import { useTheme } from "@/theme";
import { radius, tabularNums, type ThemeColors } from "@/theme/tokens";

/**
 * 3D 金属庆祝卡（对齐 demo：阶段计划 / 一本书完结时旋转弹出的金属卡）。
 *
 * - 入场：从 -78° 绕 Y 轴转到 0°，同时 0.86 → 1 缩放，像一张实体卡被推到眼前；
 * - showcase：落定后持续悬浮 ±5px，并播放一次很轻的抖动；可拖动倾斜 ±30°，松手弹回；
 * - 交互：按住拖动可左右上下倾斜，倾斜时高光带跟着位移；
 * - 内容：完成对象、日期、正确率、已刷数量与唯一编号，排版为金属铭牌式三行。
 *
 * 动效纪律：worklet 内只读写共享值 + Reanimated API。
 */
export type AwardCardData = {
  title: string;
  subtitle?: string;
  dateText: string;
  /** 0–1；null = 未统计 */
  accuracy: number | null;
  reviewed: number;
  serial: string;
  /** 可选的三格铭牌（成就墙用）；提供后覆盖默认的正确率 / 已刷 / 完成于 */
  stats?: { label: string; value: string }[];
};

const GOLD = "#D8B36A";

export function AwardCard3D({
  data,
  variant = "compact",
  entrance = true,
}: {
  data: AwardCardData;
  /** showcase：成就墙放大展示（±30° 拖拽 / 持续悬浮 / 入场轻抖）；compact：庆祝弹窗内的小卡 */
  variant?: "compact" | "showcase";
  /**
   * 是否播放独立入场。庆祝弹窗本身就是一次入场，且 RNModal 新建 surface 时
   * Reanimated 偶发收不到回写，卡会停在旋转到一半的斜面上；此时传 false 直接落位。
   */
  entrance?: boolean;
}) {
  const { colors } = useTheme();
  const { width: winW } = useWindowDimensions();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const reduced = useReducedMotion();
  const showcase = variant === "showcase";
  const maxTilt = showcase ? 30 : 14;

  const appear = useSharedValue(entrance ? 0 : 1);
  const tiltX = useSharedValue(0);
  const tiltY = useSharedValue(0);
  const shine = useSharedValue(0);
  /** 持续悬浮：±5px 往返 */
  const floatY = useSharedValue(0);
  /** 入场落定后的轻微抖动，只播一次 */
  const jitter = useSharedValue(0);

  useEffect(() => {
    if (!entrance) {
      appear.value = 1;
      return;
    }
    if (reduced) {
      appear.value = 1;
      return;
    }
    /**
     * 延后 90ms 再启动：RNModal 在 Android 上会新建 surface，effect 首次执行时
     * Reanimated 的 UI 运行时尚未挂到这张卡上，直接 withTiming 会永远停在 0（整张卡不可见）。
     * 等一帧再启动既能保留旋转入场，也给 Modal 留出 attach 时间。
     */
    const start = setTimeout(() => {
      appear.value = withTiming(1, { duration: 620 });
      if (showcase) {
        floatY.value = withRepeat(withTiming(-5, { duration: 2100 }), -1, true);
        jitter.value = withSequence(
          withTiming(-1.5, { duration: 110 }),
          withTiming(1.4, { duration: 95 }),
          withTiming(-0.9, { duration: 85 }),
          withTiming(0, { duration: 80 }),
        );
      }
    }, 90);
    /** 极端情况下动画仍未回写：1s 后落到终值，保证卡片一定可见 */
    const fallback = setTimeout(() => {
      appear.value = 1;
    }, 1000);
    return () => {
      clearTimeout(start);
      clearTimeout(fallback);
      cancelAnimation(floatY);
      cancelAnimation(jitter);
    };
  }, [appear, entrance, floatY, jitter, reduced, showcase]);

  const pan = Gesture.Pan()
    .onUpdate((event) => {
      const divisor = showcase ? 7 : 12;
      tiltY.value = Math.max(-maxTilt, Math.min(maxTilt, event.translationX / divisor));
      tiltX.value = Math.max(-maxTilt * 0.7, Math.min(maxTilt * 0.7, -event.translationY / (showcase ? 9 : 14)));
      shine.value = Math.max(-1, Math.min(1, event.translationX / 120));
    })
    .onEnd(() => {
      tiltX.value = withSpring(0, { damping: 18, stiffness: 160 });
      tiltY.value = withSpring(0, { damping: 18, stiffness: 160 });
      shine.value = withSpring(0, { damping: 20, stiffness: 140 });
    });

  const cardStyle = useAnimatedStyle(() => ({
    opacity: 1,
    transform: [
      { perspective: 900 },
      { rotateY: `${interpolate(appear.value, [0, 1], [-78, 0]) + tiltY.value}deg` },
      { rotateX: `${interpolate(appear.value, [0, 1], [8, 0]) + tiltX.value}deg` },
      { rotateZ: `${jitter.value}deg` },
      { translateY: floatY.value },
      { scale: 0.86 + appear.value * 0.14 },
    ],
  }));

  const shineStyle = useAnimatedStyle(() => ({
    opacity: 0.5 + Math.abs(shine.value) * 0.3,
    transform: [{ translateX: shine.value * 46 }, { rotate: "-18deg" }],
  }));

  const accuracy = data.accuracy === null ? "—" : Math.round(data.accuracy * 100) + "%";

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[
          styles.card,
          showcase && styles.cardShowcase,
          showcase && { width: Math.min(winW - 56, 336) },
          cardStyle,
        ]}
        accessibilityLabel={`庆祝卡：${data.title}`}
      >
        {/* 金属底：深色钢面 + 斜向拉丝 + 金色包边 */}
        <View pointerEvents="none" style={styles.metalBase} />
        <View pointerEvents="none" style={[styles.brushed, { top: -20, left: -30 }]} />
        <View pointerEvents="none" style={[styles.brushed, { top: 40, left: -10 }]} />
        <View pointerEvents="none" style={styles.edgeTop} />
        <View pointerEvents="none" style={styles.edgeBottom} />
        <Animated.View pointerEvents="none" style={[styles.sheen, shineStyle]} />

        <View style={styles.headRow}>
          <Text style={styles.kicker}>PROGRAM COMPLETE</Text>
          <View style={styles.serialChip}>
            <Text style={styles.serialChipText}>{data.serial}</Text>
          </View>
        </View>

        <Text style={[styles.title, showcase && styles.titleShowcase]} numberOfLines={2}>
          {data.title}
        </Text>
        {data.subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {data.subtitle}
          </Text>
        ) : null}

        <View style={styles.divider} />

        <View style={styles.stats}>
          {data.stats?.length === 3 ? (
            data.stats.map((stat, statIndex) => (
              <View key={stat.label} style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
                {statIndex > 0 ? <View style={styles.statDivider} /> : null}
                <View style={styles.stat}>
                  <Text style={styles.statLabel}>{stat.label}</Text>
                  <Text style={[styles.statValue, tabularNums]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>
                    {stat.value}
                  </Text>
                </View>
              </View>
            ))
          ) : (
            <>
              <View style={styles.stat}>
                <Text style={styles.statLabel}>正确率</Text>
                <Text style={[styles.statValue, tabularNums]}>{accuracy}</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={styles.statLabel}>已刷</Text>
                <Text style={[styles.statValue, tabularNums]}>
                  {data.reviewed}
                  <Text style={styles.statUnit}> 张</Text>
                </Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={styles.statLabel}>完成于</Text>
                <Text style={styles.statDate}>{data.dateText}</Text>
              </View>
            </>
          )}
        </View>

        {showcase ? <View pointerEvents="none" style={styles.embossRing} /> : null}
      </Animated.View>
    </GestureDetector>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      width: 286,
      maxWidth: "100%",
      borderRadius: radius.card,
      overflow: "hidden",
      padding: 18,
      gap: 6,
      backgroundColor: "#101A22",
      borderWidth: 1,
      borderColor: "rgba(216,179,106,0.36)",
      shadowColor: "#000000",
      shadowOpacity: 0.5,
      shadowRadius: 26,
      shadowOffset: { width: 0, height: 16 },
      elevation: 14,
    },
    cardShowcase: {
      paddingVertical: 22,
      paddingHorizontal: 22,
      borderColor: "rgba(216,179,106,0.52)",
      shadowOpacity: 0.6,
      shadowRadius: 38,
      shadowOffset: { width: 0, height: 26 },
      elevation: 20,
    },
    metalBase: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#0D161D" },
    brushed: {
      position: "absolute",
      width: 520,
      height: 90,
      backgroundColor: "rgba(255,255,255,0.045)",
      transform: [{ rotate: "-22deg" }],
    },
    edgeTop: { position: "absolute", top: 0, left: 0, right: 0, height: 1, backgroundColor: "rgba(255,255,255,0.24)" },
    edgeBottom: { position: "absolute", bottom: 0, left: 0, right: 0, height: 1, backgroundColor: "rgba(216,179,106,0.42)" },
    sheen: {
      position: "absolute",
      top: -40,
      left: 90,
      width: 64,
      height: 320,
      backgroundColor: "rgba(255,255,255,0.10)",
    },
    embossRing: {
      position: "absolute",
      right: -52,
      bottom: -64,
      width: 168,
      height: 168,
      borderRadius: 84,
      borderWidth: 22,
      borderColor: "rgba(216,179,106,0.055)",
    },
    headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    kicker: { fontSize: 8, lineHeight: 11, fontWeight: "800", letterSpacing: 1.8, color: GOLD },
    serialChip: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4, borderWidth: 1, borderColor: "rgba(216,179,106,0.4)" },
    serialChipText: { fontSize: 7, lineHeight: 10, fontWeight: "700", letterSpacing: 0.8, color: "rgba(216,179,106,0.85)" },
    title: { fontSize: 20, lineHeight: 26, fontWeight: "800", letterSpacing: 0.2, color: "#F4F7F9", marginTop: 2 },
    titleShowcase: { fontSize: 25, lineHeight: 31 },
    subtitle: { fontSize: 10, lineHeight: 14, fontWeight: "500", color: "rgba(226,236,242,0.56)" },
    divider: { height: 1, backgroundColor: "rgba(255,255,255,0.12)", marginVertical: 8 },
    stats: { flexDirection: "row", alignItems: "center" },
    stat: { flex: 1, gap: 2 },
    statDivider: { width: 1, height: 26, backgroundColor: "rgba(255,255,255,0.10)" },
    statLabel: { fontSize: 8, lineHeight: 11, fontWeight: "600", letterSpacing: 0.6, color: "rgba(226,236,242,0.48)" },
    statValue: { fontSize: 17, lineHeight: 21, fontWeight: "800", color: "#F4F7F9" },
    statUnit: { fontSize: 9, fontWeight: "600", color: "rgba(226,236,242,0.6)" },
    statDate: { fontSize: 11, lineHeight: 16, fontWeight: "700", color: "rgba(244,247,249,0.86)" },
  });
