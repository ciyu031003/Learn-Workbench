import { Platform, type StyleProp, type TextProps, type TextStyle } from "react-native";
import { SymbolView } from "expo-symbols";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";

/**
 * SF Symbols 优先图标（iOS 原生观感），Android 自动降级 Ionicons。
 * 用法：<ThemedIcon ios="sparkles" name="sparkles-outline" size={18} color={c} />
 * 映射表覆盖全端实际用到的 Ionicons 名（数据驱动图标如 career 卡片也在内）。
 */

const MAP: Record<string, string> = {
  // Tab 栏
  "home": "house",
  "home-outline": "house",
  "book": "book",
  "book-outline": "book",
  "person": "person.crop.circle",
  "person-outline": "person.crop.circle",
  "flower": "camera.macro",
  "flower-outline": "camera.macro",
  // 通用
  "add": "plus",
  "remove": "minus",
  "add-circle-outline": "plus.circle",
  "close": "xmark",
  "close-circle": "xmark.circle",
  "checkmark": "checkmark",
  "checkmark-circle": "checkmark.circle",
  "checkmark-done": "checkmark.circle.fill",
  "chevron-back": "chevron.left",
  "chevron-forward": "chevron.right",
  "chevron-up": "chevron.up",
  "chevron-down": "chevron.down",
  "search": "magnifyingglass",
  "refresh": "arrow.clockwise",
  "share-social-outline": "square.and.arrow.up",
  "open-outline": "arrow.up.forward.square",
  "trash-outline": "trash",
  "play": "play.fill",
  "pause": "pause.fill",
  "stop": "stop.fill",
  "timer": "timer",
  "flag": "flag",
  "flame": "flame",
  "sparkles": "sparkles",
  "sunny": "sun.max",
  "heart": "heart.fill",
  "heart-outline": "heart",
  "trophy": "trophy.fill",
  "alert-circle": "exclamationmark.circle.fill",
  "eye-outline": "eye",
  "eye-off-outline": "eye.slash",
  // 数据/状态
  "trending-up": "chart.line.uptrend.xyaxis",
  "trending-up-outline": "chart.line.uptrend.xyaxis",
  "cloud-offline-outline": "cloud.slash",
  "lock-closed-outline": "lock",
  "shield-checkmark-outline": "checkmark.shield",
  "person-circle-outline": "person.circle",
  "log-out-outline": "rectangle.portrait.and.arrow.right",
  "settings-outline": "gearshape",
  "options-outline": "slider.horizontal.3",
  "color-palette-outline": "paintpalette",
  "layers-outline": "square.3.layers.3d",
  "reorder-three-outline": "line.3.horizontal",
  "calendar-outline": "calendar",
  "compass-outline": "safari",
  "briefcase-outline": "briefcase",
  "chatbubble-ellipses-outline": "ellipsis.bubble",
  "chatbubbles-outline": "bubble.left.and.bubble.right",
  "git-branch-outline": "arrow.triangle.branch",
  "document-text-outline": "doc.text",
  "ribbon": "rosette",
  "ribbon-outline": "rosette",
  "radio-outline": "dot.radiowaves.left.and.right",
  "repeat-outline": "repeat",
  "barbell-outline": "figure.strengthtraining.traditional",
  // v6 P2-2：训练分类大卡片
  "apps-outline": "square.grid.2x2",
  "walk-outline": "figure.walk",
  "body-outline": "figure.flexibility",
  "basketball-outline": "figure.basketball",
  "footsteps-outline": "figure.walking",
  "ellipsis-horizontal": "ellipsis",
  // v7 P1：我的页分组卡片
  "cloud-upload-outline": "arrow.up.circle",
  "cloud-download-outline": "arrow.down.circle",
  "image-outline": "photo",
  "swap-horizontal": "arrow.left.arrow.right",
  "help-circle-outline": "questionmark.circle",
  "information-circle-outline": "info.circle",
  "stats-chart-outline": "chart.bar",
  "pulse-outline": "waveform.path.ecg",
  "print-outline": "printer",
  "checkmark-done-outline": "checkmark.circle",
  "moon-outline": "moon",
  "water-outline": "drop",
  "sunny-outline": "sun.max",
  "restaurant-outline": "fork.knife",
  // v2.0.1：食物贴纸的分类图标（lib/food-icons.ts → Ionicons → SF Symbols）
  "restaurant": "fork.knife",
  "fast-food": "takeoutbag.and.cup.and.straw",
  "fish": "fish",
  "leaf": "leaf",
  "nutrition": "carrot",
  "cafe": "cup.and.saucer",
  "ice-cream": "birthday.cake",
  "pizza": "fork.knife.circle",
  "time-outline": "clock",
  "bulb-outline": "lightbulb",
  "sparkles-outline": "sparkles",
};

type IoniconName = keyof typeof Ionicons.glyphMap;
type MaterialCommunityIconName = keyof typeof MaterialCommunityIcons.glyphMap;

export function ThemedIcon({
  ios,
  name,
  size = 20,
  color,
  weight = "regular",
  style,
}: {
  ios?: string;
  name: IoniconName;
  size?: number;
  color?: string;
  weight?: "regular" | "medium" | "semibold" | "bold";
  style?: StyleProp<TextStyle>;
} & Omit<TextProps, "style">) {
  if (Platform.OS === "ios") {
    return (
      <SymbolView
        name={(ios ?? MAP[name] ?? "circle") as never}
        size={size}
        tintColor={color}
        weight={weight}
        style={style as never}
      />
    );
  }
  return <Ionicons name={name} size={size} color={color} style={style} />;
}

/**
 * 运动图标专用渲染层：iOS 走 SF Symbols，Android 使用 MaterialCommunityIcons。
 * 独立于通用 ThemedIcon，避免把通用图标 name 联合类型扩宽。
 */
export function SportThemedIcon({
  name,
  sf,
  size = 20,
  color,
  weight = "regular",
  style,
}: {
  name: MaterialCommunityIconName;
  sf: string;
  size?: number;
  color?: string;
  weight?: "regular" | "medium" | "semibold" | "bold";
  style?: StyleProp<TextStyle>;
}) {
  if (Platform.OS === "ios") {
    return (
      <SymbolView
        name={sf as never}
        size={size}
        tintColor={color}
        weight={weight}
        style={style as never}
      />
    );
  }
  return <MaterialCommunityIcons name={name} size={size} color={color} style={style} />;
}
