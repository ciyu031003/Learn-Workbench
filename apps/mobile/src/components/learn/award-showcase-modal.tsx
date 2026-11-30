import { useMemo, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BlurView } from "expo-blur";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { AwardCard3D, type AwardCardData } from "@/components/award-card-3d";
import { Icon } from "@/components/ui/icon";
import { haptics } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { useTheme } from "@/theme";
import { radius, spacing, typography, type ThemeColors } from "@/theme/tokens";

/**
 * 学习成就 · 3D 展示层。
 *
 * 点击成就卡不再跳转任何页面：整屏压暗，金属卡从屏幕中央旋转弹出，
 * 持续悬浮 + 入场轻抖；手指拖动可倾斜到 ±30°，松手弹回。
 * 底部三枚胶囊可直接切换另外两张成就。
 */
export function AwardShowcaseModal({
  visible,
  items,
  initialIndex = 0,
  onClose,
}: {
  visible: boolean;
  items: AwardCardData[];
  initialIndex?: number;
  onClose: () => void;
}) {
  const { colors, dark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, dark), [colors, dark]);
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(initialIndex);

  if (items.length === 0) return null;
  const active = items[Math.max(0, Math.min(index, items.length - 1))];

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
        <BlurView intensity={28} tint="dark" style={StyleSheet.absoluteFill} />
        <View pointerEvents="none" style={[styles.orb, styles.orbGold]} />
        <View pointerEvents="none" style={[styles.orb, styles.orbBlue]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="关闭成就展示" />

        <Animated.View entering={reduced ? undefined : FadeIn.duration(260)} exiting={reduced ? undefined : FadeOut.duration(160)} style={styles.content}>
          <View style={styles.head}>
            <View style={styles.headText}>
              <Text style={styles.kicker}>ACHIEVEMENT · 3D</Text>
              <Text style={styles.title}>学习成就</Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={styles.close}
              accessibilityRole="button"
              accessibilityLabel="关闭成就展示"
            >
              <Icon name="close" size={18} weight="bold" color="rgba(255,255,255,0.86)" />
            </Pressable>
          </View>

          <View style={styles.cardStage}>
            <AwardCard3D key={active.serial + index} data={active} variant="showcase" />
          </View>

          <Text style={styles.hint}>拖动卡片可倾斜 · 松手自动回正</Text>

          <View style={styles.dots}>
            {items.map((item, itemIndex) => {
              const selected = itemIndex === index;
              return (
                <Pressable
                  key={item.serial}
                  onPress={() => {
                    haptics.soft();
                    setIndex(itemIndex);
                  }}
                  style={[styles.dot, selected && styles.dotActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={item.title + "成就"}
                >
                  <Text style={[styles.dotText, selected && styles.dotTextActive]} numberOfLines={1}>
                    {item.title}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const makeStyles = (colors: ThemeColors, dark: boolean) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: "rgba(3,7,10,0.94)", justifyContent: "center" },
    orb: { position: "absolute", borderRadius: 999 },
    orbGold: {
      width: 360,
      height: 360,
      top: -120,
      right: -120,
      backgroundColor: "rgba(216,179,106,0.13)",
    },
    orbBlue: {
      width: 420,
      height: 420,
      bottom: -180,
      left: -150,
      backgroundColor: "rgba(72,122,180,0.14)",
    },
    content: { flex: 1, paddingHorizontal: spacing.xl, paddingTop: Platform.OS === "ios" ? 72 : 56, paddingBottom: 44, gap: spacing.md },
    head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    headText: { gap: 2 },
    kicker: { ...typography.eyebrow, letterSpacing: 1.6, color: "rgba(216,179,106,0.86)" },
    title: { ...typography.title1, color: "#F6F8FA" },
    close: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(255,255,255,0.10)",
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: "rgba(255,255,255,0.16)",
    },
    cardStage: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 320 },
    hint: { ...typography.meta, color: "rgba(255,255,255,0.46)", textAlign: "center" },
    dots: { flexDirection: "row", justifyContent: "center", gap: 8 },
    dot: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.pill,
      backgroundColor: "rgba(255,255,255,0.07)",
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: "rgba(255,255,255,0.10)",
    },
    dotActive: { backgroundColor: "rgba(216,179,106,0.20)", borderColor: "rgba(216,179,106,0.5)" },
    dotText: { ...typography.micro, fontWeight: "700", color: "rgba(255,255,255,0.58)" },
    dotTextActive: { color: "#F4E4C3" },
  });
