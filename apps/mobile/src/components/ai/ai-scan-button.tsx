import { useCallback, useMemo, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { Icon } from "@/components/ui/icon";
import { analyzeImage, loadAiStatus, type AiScanKind } from "@/lib/ai/secure-ai-config";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme";
import { radius, spacing, typography, type ThemeColors } from "@/theme/tokens";

/**
 * 拍照识别按钮：拍照 / 从相册选图 → 直接调用用户本机配置的 AI 服务 → 把结构化结果回填表单。
 *
 * 这里只负责「取图 + 识别 + 回调」，不直接写数据库：调用方必须把结果放进可编辑表单，
 * 用户确认后再走原有的保存逻辑。
 */
export function AiScanButton({
  kind,
  onResult,
  compact = false,
}: {
  kind: AiScanKind;
  onResult: (data: Record<string, unknown>) => void;
  compact?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const pickAndScan = useCallback(
    async (source: "camera" | "library") => {
      if (busy) return;
      try {
        if (source === "camera") {
          const permission = await ImagePicker.requestCameraPermissionsAsync();
          if (!permission.granted) {
            Alert.alert("需要相机权限", "请在系统设置里允许访问相机后再拍照识别。");
            return;
          }
        }
        const result =
          source === "camera"
            ? await ImagePicker.launchCameraAsync({
                mediaTypes: ["images"],
                quality: 0.7,
                base64: true,
                allowsEditing: false,
              })
            : await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ["images"],
                quality: 0.7,
                base64: true,
                allowsEditing: false,
              });
        if (result.canceled || !result.assets[0]?.base64) return;

        const asset = result.assets[0];
        const base64 = asset.base64;
        if (!base64) return;
        setBusy(true);
        setStatus("正在识别…");
        const data = await analyzeImage({
          kind,
          base64,
          mimeType: asset.mimeType || "image/jpeg",
        });
        haptics.success();
        onResult(data);
        setStatus("已识别 · 请核对后保存");
      } catch (error) {
        haptics.error();
        setStatus(null);
        Alert.alert("识别失败", error instanceof Error ? error.message : "请稍后重试");
      } finally {
        setBusy(false);
      }
    },
    [busy, kind, onResult]
  );

  const start = useCallback(async () => {
    const statusInfo = await loadAiStatus();
    if (!statusInfo.hasKey) {
      Alert.alert("先配置 AI 服务", "识别需要你自己的 API 密钥。密钥只保存在本机，不会上传云端。", [
        { text: "稍后", style: "cancel" },
        { text: "去设置", onPress: () => router.push("/ai-settings" as never) },
      ]);
      return;
    }
    if (Platform.OS === "web") {
      void pickAndScan("library");
      return;
    }
    Alert.alert("图片来源", "拍照或从相册选择一张健康数据 / 食物图片", [
      { text: "拍照", onPress: () => void pickAndScan("camera") },
      { text: "从相册选择", onPress: () => void pickAndScan("library") },
      { text: "取消", style: "cancel" },
    ]);
  }, [pickAndScan]);

  return (
    <Pressable
      onPress={() => void start()}
      disabled={busy}
      style={({ pressed }) => [styles.root, compact && styles.rootCompact, pressed && styles.pressed, busy && styles.busy]}
      accessibilityRole="button"
      accessibilityLabel={kind === "sleep" ? "拍照识别睡眠数据" : "拍照识别饮食营养"}
      accessibilityState={{ disabled: busy, busy }}
    >
      <View style={styles.icon}>
        <Icon name="camera" size={18} weight="fill" color={colors.primary} />
      </View>
      <View style={styles.body}>
        <Text style={styles.title}>{busy ? "识别中…" : "拍照识别"}</Text>
        <Text style={styles.sub} numberOfLines={1}>
          {status ?? (kind === "sleep" ? "健康 App 截图 / 手环记录" : "餐盘 / 包装 / 菜单")}
        </Text>
      </View>
      <View style={styles.spark}>
        <Icon name="sparkle" size={13} weight="fill" color={colors.primary} />
      </View>
    </Pressable>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      minHeight: 58,
      borderRadius: radius.control,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      backgroundColor: colors.primarySoft,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: colors.primary + "33",
    },
    rootCompact: { minHeight: 50 },
    pressed: { opacity: 0.82 },
    busy: { opacity: 0.66 },
    icon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceStrong,
    },
    body: { flex: 1, gap: 1 },
    title: { ...typography.caption, fontWeight: "800", color: colors.text },
    sub: { ...typography.micro, color: colors.textMuted },
    spark: {
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceStrong,
    },
  });
