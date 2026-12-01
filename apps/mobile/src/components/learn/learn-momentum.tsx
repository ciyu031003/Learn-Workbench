import { useMemo } from "react";
import { Text, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { PressableScale } from "@/components/pressable-scale";
import { RingProgress } from "@/components/ring-progress";
import { useTheme } from "@/theme";

import { makeStyles } from "./learn-styles";
import type { LearnMomentumModel } from "./learn-momentum-model";

const SECONDARY_ICONS = {
  tasks: "list",
  review: "alarm",
  exam408: "flag",
} as const;

/**
 * ② 今日学习动量卡（Duolingo 式「每日目标 + 下一步」）。
 *
 * 目的不是再堆一个入口，而是回答三个问题：
 * 1) 今天已经学了多少？（25 分钟目标环）
 * 2) 现在最该做什么？（到期复习 / 今日任务 / 继续阅读 / 408 速刷）
 * 3) 想换个方向时去哪？（任务 / 复习 / 408 三个快捷入口）
 *
 * 纯展示组件；推荐逻辑与跳转都在 use-learn-screen 的 momentum 模型里。
 */
export function LearnMomentumCard({ model }: { model: LearnMomentumModel }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <View style={styles.momentumCard}>
      {/* 装饰光晕：与职业能力盘点 / 408 冲刺卡同一套材质语言 */}
      <View pointerEvents="none" style={styles.momentumGlow} />
      <View pointerEvents="none" style={styles.momentumGlowWarm} />

      <View style={styles.momentumTop}>
        <RingProgress
          size={66}
          strokeWidth={7}
          progress={model.goalPercent}
          color={model.goalReached ? colors.success : undefined}
        >
          <Text maxFontSizeMultiplier={1.25} style={styles.momentumValue}>
            {model.todayMinutes}/{model.goalMinutes}
          </Text>
          <Text maxFontSizeMultiplier={1.25} style={styles.momentumUnit}>分钟</Text>
        </RingProgress>
        <View style={styles.momentumCopy}>
          <Text style={styles.momentumKicker}>{model.kicker}</Text>
          <Text style={styles.momentumTitle} numberOfLines={2}>
            {model.title}
          </Text>
          <Text style={styles.momentumMeta} numberOfLines={2}>
            {model.meta}
          </Text>
        </View>
        {model.streak > 0 ? (
          <View style={styles.streakPill}>
            <Icon name="flame" size={13} weight="fill" color={colors.warning} />
            <Text style={styles.streakText}>{model.streak}天</Text>
          </View>
        ) : null}
      </View>

      <PressableScale
        haptic
        hitSlop={6}
        scaleTo={0.985}
        onPress={model.onCta}
        style={styles.momentumCta}
        accessibilityRole="button"
        accessibilityLabel={model.ctaA11y}
      >
        <Text style={styles.momentumCtaText}>{model.cta}</Text>
        <Icon name="chevron" size={14} weight="bold" color={colors.primary} />
      </PressableScale>

      <View style={styles.quickRow}>
        {model.secondary.map((item) => (
          <PressableScale
            key={item.key}
            haptic
            hitSlop={4}
            scaleTo={0.96}
            onPress={item.onPress}
            style={styles.quickChip}
            accessibilityRole="button"
            accessibilityLabel={item.a11y}
          >
            <Icon name={SECONDARY_ICONS[item.key]} size={12} weight="regular" color={colors.textMuted} />
            <Text style={styles.quickChipText} numberOfLines={1}>
              {item.label}
            </Text>
          </PressableScale>
        ))}
      </View>
    </View>
  );
}
