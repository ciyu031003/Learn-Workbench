import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { DURATION, useReducedMotion } from "@/lib/motion";
import { staggerDelay } from "@/lib/stagger";

/** 骨架屏 -> 真实内容的过渡（成长页 / 数据看板共用）。 */
export const GROWTH_REVEAL_OFFSET = 6;

/**
 * 入场包装：减弱动态时**直接渲染普通 View**。
 *
 * 修复（2026-12）：`useReducedMotion()` 初始值是 false、异步读取系统设置后才变 true。
 * 旧实现只把 `entering` 置空，但 Animated.View 已经带着「初始 opacity: 0」的入场动画，
 * 延迟较大的后几项（index ≥ 4）会在动画开始前被切掉，永久停在 opacity 0 ——
 * 真机「减少动态效果」下表现为页面下半截整块空白。现在切换为普通 View，内容一定可见。
 */
export function GrowthReveal({
  children,
  index = 0,
  style,
}: {
  children: ReactNode;
  index?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  if (reduced) {
    return <View style={style}>{children}</View>;
  }
  return (
    <Animated.View
      style={style}
      entering={FadeInDown.withInitialValues({ opacity: 0, translateY: GROWTH_REVEAL_OFFSET })
        .duration(DURATION.base)
        .delay(staggerDelay(index))}
    >
      {children}
    </Animated.View>
  );
}
