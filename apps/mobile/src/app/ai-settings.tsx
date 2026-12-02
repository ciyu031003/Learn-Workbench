import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Icon } from "@/components/ui/icon";
import { V15Button, V15Card, V15Header, V15IconButton, V15Note, V15Scroll, V15Section } from "@/components/v15/v15-ui";
import { useV15 } from "@/components/v15/v15-theme";
import {
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  clearAiKey,
  loadAiStatus,
  saveAiConfig,
} from "@/lib/ai/secure-ai-config";
import { haptics } from "@/lib/haptics";
import {
  AI_PROVIDER_PRESETS,
  CUSTOM_AI_PROVIDER_ID,
  aiModelVisionSupport,
  aiProviderByBaseUrl,
  aiProviderById,
  aiProviderHasModel,
  defaultAiModelFor,
} from "@learn-workbench/shared/ai-providers";
import { typography } from "@/theme/tokens";

/**
 * AI 识图设置（三级页）。
 *
 * 密钥只写入 iOS Keychain / Android Keystore（expo-secure-store），
 * 不进入同步队列、不上传学习工作台服务器、不写日志。
 */
export default function AiSettingsScreen() {
  const p = useV15();
  const styles = useMemo(() => makeStyles(p), [p]);
  const [baseUrl, setBaseUrl] = useState(DEFAULT_AI_BASE_URL);
  const [model, setModel] = useState(DEFAULT_AI_MODEL);
  const [apiKey, setApiKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [providerId, setProviderId] = useState(CUSTOM_AI_PROVIDER_ID);
  const [customModel, setCustomModel] = useState(false);

  const provider = aiProviderById(providerId);
  const visionSupport = aiModelVisionSupport(providerId, model);

  const pickProvider = useCallback((id: string) => {
    setProviderId(id);
    setCustomModel(false);
    const preset = aiProviderById(id);
    if (!preset || id === CUSTOM_AI_PROVIDER_ID) {
      setCustomModel(true);
      return;
    }
    setBaseUrl(preset.baseUrl);
    setModel(defaultAiModelFor(id));
  }, []);

  const load = useCallback(async () => {
    const status = await loadAiStatus();
    setBaseUrl(status.baseUrl);
    setModel(status.model);
    setHasKey(status.hasKey);
    const matched = aiProviderByBaseUrl(status.baseUrl);
    setProviderId(matched?.id ?? CUSTOM_AI_PROVIDER_ID);
    // 旧配置的模型可能不在预设里：此时直接进入「自定义模型」，否则 chip 会没有选中项
    setCustomModel(!matched || matched.id === CUSTOM_AI_PROVIDER_ID || !aiProviderHasModel(matched.id, status.model));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 页面进入时从本机安全存储读取配置，属于外部系统订阅
    void load();
  }, [load]);

  const goBack = useCallback(() => {
    if (typeof router.canGoBack === "function" && router.canGoBack()) router.back();
    else router.replace("/settings" as never);
  }, []);

  const save = useCallback(async () => {
    // 首次配置必须填 Key；否则会出现「提示已保存，但状态仍是未配置」的假成功
    if (!hasKey && !apiKey.trim()) {
      haptics.warning();
      Alert.alert("请填写 API Key", "首次配置需要输入服务商提供的 API 密钥。");
      return;
    }
    if (!/^https?:\/\/.+/i.test(baseUrl.trim())) {
      haptics.error();
      Alert.alert("Base URL 格式不正确", "请填写以 http:// 或 https:// 开头的服务地址。");
      return;
    }
    setSaving(true);
    try {
      await saveAiConfig({ baseUrl, model, apiKey });
      haptics.success();
      setApiKey("");
      await load();
      Alert.alert("已保存", "密钥已写入本机安全存储，不会上传云端。");
    } catch {
      haptics.error();
      Alert.alert("保存失败", "本机安全存储不可用，请稍后重试。");
    } finally {
      setSaving(false);
    }
  }, [apiKey, baseUrl, hasKey, load, model]);

  const remove = useCallback(() => {
    Alert.alert("删除本机密钥？", "删除后拍照识别会停止，直到重新填写。", [
      { text: "取消", style: "cancel" },
      {
        text: "删除",
        style: "destructive",
        onPress: () => {
          void (async () => {
            await clearAiKey();
            haptics.warning();
            setApiKey("");
            setHasKey(false);
          })();
        },
      },
    ]);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: p.canvas }}>
      <V15Scroll p={p}>
        <V15Header
          p={p}
          kicker="AI · LOCAL KEY"
          title="API 接入"
          subtitle="AI 识图 · 密钥只存本机"
          onBack={goBack}
          actions={<V15IconButton p={p} icon="close" label="关闭" onPress={goBack} size={16} weight="bold" />}
        />

        <V15Card p={p} style={{ marginTop: 16 }}>
          <View style={styles.securityHead}>
            <View style={[styles.securityIcon, { backgroundColor: p.greenSoft }]}>
              <Icon name="lock" size={19} weight="fill" color={p.green} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.securityTitle, { color: p.ink }]}>密钥只保存在这台手机</Text>
              <Text style={[styles.securitySub, { color: p.sub }]}>iOS Keychain / Android Keystore</Text>
            </View>
            <View style={[styles.chip, { backgroundColor: hasKey ? p.greenSoft : p.card2 }]}>
              <Text style={[styles.chipText, { color: hasKey ? p.green : p.sub }]}>{hasKey ? "已配置" : "未配置"}</Text>
            </View>
          </View>

          {[
            "不会上传到学习工作台服务器，也不会进入云端同步。",
            "图片只在你点击识别时，从手机直接发送给你填写的 AI 服务商。",
            "随时可以删除密钥；删除后不会影响已保存的学习与健康数据。",
          ].map((line) => (
            <View key={line} style={styles.bulletRow}>
              <View style={[styles.bullet, { backgroundColor: p.green }]} />
              <Text style={[styles.bulletText, { color: p.sub }]}>{line}</Text>
            </View>
          ))}
        </V15Card>

        <V15Section p={p} title="服务配置" right="OpenAI 兼容接口" />
        <V15Card p={p}>
          <View style={styles.providerHead}>
            <Text style={[styles.label, { color: p.sub, marginBottom: 0 }]}>服务商</Text>
            <Text style={[styles.autoHint, { color: p.faint }]}>选服务商后自动填 Base URL</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.providerRow}
            style={styles.providerScroll}
          >
            {AI_PROVIDER_PRESETS.map((item) => {
              const active = item.id === providerId;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    haptics.light();
                    pickProvider(item.id);
                  }}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={"选择服务商 " + item.name}
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.providerChip,
                    { borderColor: active ? p.ink : p.line, backgroundColor: active ? p.ink : p.card2 },
                  ]}
                >
                  <Text style={[styles.providerChipText, { color: active ? p.card : p.sub }]}>
                    {item.shortName}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {provider?.note ? (
            <Text style={[styles.providerNote, { color: p.faint }]}>{provider.note}</Text>
          ) : null}

          <View style={[styles.providerHead, { marginTop: 14 }]}>
            <Text style={[styles.label, { color: p.sub, marginBottom: 0 }]}>模型</Text>
            {provider && provider.models.length > 0 ? (
              <Pressable
                onPress={() => setCustomModel((value) => !value)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={customModel ? "使用预设模型" : "自定义模型名"}
              >
                <Text style={[styles.autoHint, { color: p.blue }]}>
                  {customModel ? "用预设模型" : "自定义模型"}
                </Text>
              </Pressable>
            ) : null}
          </View>
          {provider && provider.models.length > 0 && !customModel ? (
            <View style={styles.modelWrap}>
              {provider.models.map((item) => {
                const active = item.id === model;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      haptics.light();
                      setModel(item.id);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={item.label + " " + item.id}
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.modelChip,
                      { borderColor: active ? p.blue : p.line, backgroundColor: active ? p.blueSoft : p.card2 },
                    ]}
                  >
                    <Text style={[styles.modelChipText, { color: active ? p.blue : p.sub }]}>{item.label}</Text>
                    <Text style={[styles.modelChipMeta, { color: p.faint }]} numberOfLines={1}>
                      {item.vision === false ? "文本" : "识图"} · {item.id}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <TextInput
              value={model}
              onChangeText={setModel}
              placeholder={DEFAULT_AI_MODEL}
              placeholderTextColor={p.faint}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.input, { backgroundColor: p.card2, borderColor: p.line, color: p.ink }]}
              accessibilityLabel="AI 模型名"
            />
          )}
          {visionSupport === false ? (
            <Text style={[styles.visionWarn, { color: p.red }]}>
              当前模型标注为文本模型，识图可能不可用；请改选带「识图」说明的模型。
            </Text>
          ) : null}

          <Text style={[styles.label, { color: p.sub, marginTop: 14 }]}>API Base URL</Text>
          <TextInput
            value={baseUrl}
            onChangeText={setBaseUrl}
            placeholder={DEFAULT_AI_BASE_URL}
            placeholderTextColor={p.faint}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, { backgroundColor: p.card2, borderColor: p.line, color: p.ink }]}
            accessibilityLabel="AI 服务地址"
          />

          <Text style={[styles.label, { color: p.sub, marginTop: 14 }]}>API Key</Text>
          <View style={[styles.keyRow, { backgroundColor: p.card2, borderColor: p.line }]}>
            <TextInput
              value={apiKey}
              onChangeText={setApiKey}
              placeholder={hasKey ? "已保存 · 留空表示不修改" : "sk-…"}
              placeholderTextColor={p.faint}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!showKey}
              style={[styles.keyInput, { color: p.ink }]}
              accessibilityLabel="AI API 密钥"
            />
            <Pressable
              onPress={() => setShowKey((value) => !value)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={showKey ? "隐藏密钥" : "显示密钥"}
            >
              <Text style={[styles.showKey, { color: p.sub }]}>{showKey ? "隐藏" : "显示"}</Text>
            </Pressable>
          </View>

          <V15Button p={p} label="保存到本机" icon="check" loading={saving} onPress={() => void save()} style={{ marginTop: 16 }} />
          {hasKey ? (
            <Pressable onPress={remove} hitSlop={8} accessibilityRole="button" accessibilityLabel="删除本机 AI 密钥" style={styles.removeRow}>
              <Text style={[styles.removeText, { color: p.red }]}>删除本机密钥</Text>
            </Pressable>
          ) : null}
        </V15Card>

        <V15Note p={p}>
          识图结果只会回填到可编辑表单，保存与否由你决定。隐私政策「AI 功能与 API 密钥」一节有完整说明。
        </V15Note>

        <Pressable
          onPress={() => router.push("/privacy" as never)}
          style={[styles.privacyLink, { borderColor: p.line }]}
          accessibilityRole="button"
          accessibilityLabel="查看隐私政策"
        >
          <Icon name="lock" size={15} weight="regular" color={p.sub} />
          <Text style={[styles.privacyText, { color: p.sub }]}>查看隐私政策</Text>
          <Icon name="chevron" size={13} weight="bold" color={p.faint} />
        </Pressable>

        <View style={{ height: 28 }} />
      </V15Scroll>
    </View>
  );
}

const makeStyles = (p: ReturnType<typeof useV15>) =>
  StyleSheet.create({
    securityHead: { flexDirection: "row", alignItems: "center", gap: 12 },
    securityIcon: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
    securityTitle: { ...typography.callout, fontWeight: "800" },
    securitySub: { ...typography.micro, marginTop: 2 },
    chip: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
    chipText: { ...typography.micro, fontWeight: "800" },
    bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 9 },
    bullet: { width: 4, height: 4, borderRadius: 2, marginTop: 7 },
    bulletText: { ...typography.caption, flex: 1, lineHeight: 18 },
    label: { ...typography.micro, fontWeight: "700", marginBottom: 6 },
    providerHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 },
    autoHint: { ...typography.micro },
    providerScroll: { marginHorizontal: -4 },
    providerRow: { gap: 8, paddingHorizontal: 4, paddingVertical: 1 },
    providerChip: { minHeight: 34, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
    providerChipText: { ...typography.micro, fontWeight: "800" },
    providerNote: { ...typography.micro, lineHeight: 17, marginTop: 8 },
    modelWrap: { gap: 8 },
    modelChip: { borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9, gap: 2 },
    modelChipText: { ...typography.caption, fontWeight: "700" },
    modelChipMeta: { ...typography.micro },
    visionWarn: { ...typography.micro, lineHeight: 17, marginTop: 8 },
    input: { minHeight: 46, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, ...typography.caption },
    keyRow: { minHeight: 46, borderRadius: 14, borderWidth: 1, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 8 },
    keyInput: { flex: 1, ...typography.caption, paddingVertical: 10 },
    showKey: { ...typography.micro, fontWeight: "700" },
    removeRow: { alignItems: "center", paddingVertical: 12 },
    removeText: { ...typography.caption, fontWeight: "700" },
    privacyLink: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, marginTop: 12 },
    privacyText: { ...typography.caption, fontWeight: "600", flex: 1 },
  });
