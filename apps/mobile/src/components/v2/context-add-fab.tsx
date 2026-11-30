import { Pressable, StyleSheet, View } from "react-native";
import type { EdgeInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/ui/icon";
import { haptics } from "@/lib/haptics";
import { openQuickAdd } from "@/lib/quick-add-store";
import { useTheme } from "@/theme";
import type { ThemeColors } from "@/theme/tokens";

/**
 * 全局橙色液态玻璃加号（对齐 demo .tab-plus）。
 *
 * 只负责按钮本体：点开后由根布局的 <QuickAddOverlay /> 渲染菜单。
 * 不再从底栏内部挂 RN Modal —— Android 15 + Fabric 下该位置的 Modal 偶尔
 * 不参与绘制（无障碍可见、画面透明、点击失效），根级覆盖层是稳定解。
 */
export function ContextAddFab(_props: { insets: EdgeInsets }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="快捷添加"
      onPress={() => {
        haptics.soft();
        openQuickAdd();
      }}
      style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
    >
      <View pointerEvents="none" style={styles.fabSheen} />
      <View pointerEvents="none" style={styles.fabRing} />
      <Icon name="plus" size={26} weight="bold" color="#FFFFFF" />
    </Pressable>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    fab: {
      width: 60,
      height: 60,
      borderRadius: 30,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#F45B0B",
      shadowColor: "#C44700",
      shadowOpacity: 0.34,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 8 },
      elevation: 12,
      overflow: "hidden",
    },
    fabPressed: { transform: [{ scale: 0.92 }], shadowOpacity: 0.2 },
    fabSheen: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: "46%",
      backgroundColor: "rgba(255,255,255,0.20)",
    },
    fabRing: {
      position: "absolute",
      top: 4,
      left: 4,
      right: 4,
      bottom: 4,
      borderRadius: 26,
      borderWidth: 1,
      borderColor: "rgba(255,255,255,0.28)",
    },
  });
