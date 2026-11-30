import { useCallback, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { V15Card, V15Header, V15IconButton, V15Scroll, V15Section } from "@/components/v15/v15-ui";
import { useV15 } from "@/components/v15/v15-theme";
import { typography } from "@/theme/tokens";

/**
 * 隐私政策（应用内可读版）。
 * 重点说明：AI API 密钥只保存在本机安全存储，不上传云端；图片直连用户选择的服务商。
 */
const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: "一、我们保存哪些数据",
    body: [
      "学习记录、任务、刷题与背诵进度、健康记录（睡眠 / 饮食 / 训练 / 饮水）等，用于在你的设备上展示统计与提醒。",
      "登录后，业务数据会在你的设备与学习工作台云端账号之间同步；未登录时只保存在本机。",
    ],
  },
  {
    title: "二、数据存放在哪里",
    body: [
      "本机数据存放在应用私有目录；云端数据存放在你的账号下，仅用于多设备同步。",
      "我们不读取与学习、健康无关的文件，也不把你的数据出售给第三方。",
    ],
  },
  {
    title: "三、AI 功能与 API 密钥（重点）",
    body: [
      "AI 拍照识别是可选功能，需要你自行填写 AI 服务商的 API Base URL、模型名与 API 密钥。",
      "API 密钥只写入本机安全存储（iOS Keychain / Android Keystore），不会上传到学习工作台服务器，不会进入云端同步队列，也不会写入日志或诊断包。",
      "只有当你主动点击「拍照识别」时，所选图片才会从设备直接发送到你填写的第三方 AI 服务商，用于提取睡眠或饮食数据；请求不经过学习工作台后端。",
      "第三方服务商如何处理图片与文本，受该服务商自己的隐私政策约束。你可以随时在「设置 → AI 识图」删除密钥，删除后识别功能立即停止。",
      "识别结果只会回填到可编辑表单，是否保存由你确认，不会静默写入数据库。",
    ],
  },
  {
    title: "四、系统权限",
    body: [
      "相机 / 相册：仅在你主动拍照或选择图片时使用。",
      "健康数据：仅在你授权后读取睡眠、训练等记录，用于生成统计；可随时在系统设置中撤销。",
      "通知：仅用于学习提醒，可在系统设置中关闭。",
    ],
  },
  {
    title: "五、你的控制权",
    body: [
      "你可以在设置中退出登录、清空本机数据、删除 AI 密钥，或撤销系统权限。",
      "如需删除云端账号与数据，请通过应用内「关于 Workbench」中的联系方式与我们联系。",
    ],
  },
  {
    title: "六、联系我们",
    body: ["如对本政策有疑问，可通过应用内「关于 Workbench」页面提供的方式联系开发者。"],
  },
];

export default function PrivacyScreen() {
  const p = useV15();
  const styles = useMemo(() => makeStyles(p), [p]);
  const goBack = useCallback(() => {
    if (typeof router.canGoBack === "function" && router.canGoBack()) router.back();
    else router.replace("/settings" as never);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: p.canvas }}>
      <V15Scroll p={p}>
        <V15Header
          p={p}
          kicker="PRIVACY · POLICY"
          title="隐私政策"
          subtitle="数据边界 · 本地密钥 · 第三方 AI"
          onBack={goBack}
          actions={<V15IconButton p={p} icon="close" label="关闭" onPress={goBack} size={16} weight="bold" />}
        />

        <V15Card p={p} style={{ marginTop: 16 }}>
          <Text style={[styles.lead, { color: p.ink }]}>一句话说明</Text>
          <Text style={[styles.body, { color: p.sub }]}>
            学习与健康数据用于给你自己看；AI 密钥只留在本机，图片只在你主动识别时直达你选择的服务商。
          </Text>
        </V15Card>

        {SECTIONS.map((section) => (
          <View key={section.title} style={styles.section}>
            <V15Section p={p} title={section.title} />
            <V15Card p={p}>
              {section.body.map((paragraph) => (
                <Text key={paragraph} style={[styles.body, { color: p.sub }]}>
                  {paragraph}
                </Text>
              ))}
            </V15Card>
          </View>
        ))}

        <Text style={[styles.footer, { color: p.faint }]}>最后更新：2026 年 11 月</Text>
        <View style={{ height: 28 }} />
      </V15Scroll>
    </View>
  );
}

const makeStyles = (p: ReturnType<typeof useV15>) =>
  StyleSheet.create({
    lead: { ...typography.callout, fontWeight: "800", marginBottom: 6 },
    section: { gap: 2, marginTop: 4 },
    body: { ...typography.caption, lineHeight: 20, marginBottom: 7 },
    footer: { ...typography.micro, textAlign: "center", marginTop: 18 },
  });
