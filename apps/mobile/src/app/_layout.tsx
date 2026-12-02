import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Stack, usePathname } from "expo-router";
import { InteractionManager, AppState, LogBox, StatusBar as RNStatusBar, StyleSheet } from "react-native";
import * as Device from "expo-device";
import * as ScreenOrientation from "expo-screen-orientation";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { ErrorBoundary } from "@/components/error-boundary";
import { DailyBackground } from "@/components/daily-background";
import { BlurTargetProvider } from "@/components/blur-target";
import { ThemeProvider } from "@/theme";
import { useTheme } from "@/theme";
import { noteScreenPath } from "@/lib/back-target";
import type { ThemeColors } from "@/theme/tokens";
import { startSyncEngine } from "@/lib/sync-engine";
import { hydrateLearningContent } from "@/lib/content-store";
import { silentCheckForUpdate } from "@/lib/ota";
import { useUpdateStore } from "@/store/update-store";
import { installCrashCapture, recordCrumb, setCurrentScreen, setCrashCaptureAppState } from "@/lib/crash-capture";
import { flushPersistWrites, setPersistDiagnosticSink } from "@/lib/persist";
import { promptPendingCrash } from "@/lib/crash-upload";
import { UpdateSheet } from "@/components/update-sheet";
import { GlobalFocusTimer } from "@/components/global-focus-timer";
import { QuickAddOverlay } from "@/components/v2/quick-add-overlay";
import { FloatingFocusTimer } from "@/components/floating-focus-timer";
import { StudyTimeTracker } from "@/components/study-time-tracker";
import { secureToken } from "@/lib/secure-token";
import { useAppStore } from "@/store/app-store";
import { fetchIdentity } from "@/lib/identity";
import { setMotionUserEnabled } from "@/theme/motion";
import { migrateLegacySports } from "@/store/sport-legacy";
import { rearmStoredHealthReminders } from "@/lib/health/health-reminder";
import {
  classifyDeviceTier,
  describeStartupDecision,
  evaluateStartupGate,
  setDeviceTier,
  type DeviceTier,
  type StartupGateDecision,
} from "@/lib/startup-gate";
import * as SplashScreen from "expo-splash-screen";
/** 开发期只屏蔽已知噪音（Reanimated web-only 依赖 / InteractionManager 弃用 / @noble exports 回退）；真实错误仍然照常弹出。 */
if (__DEV__) {
  LogBox.ignoreLogs([
    "[Reanimated] Dependencies should only be used on the web",
    "InteractionManager has been deprecated",
    "Attempted to import the module",
    "ProgressBarAndroid has been extracted",
    "SafeAreaView has been deprecated",
    "Clipboard has been extracted",
    "PushNotificationIOS has been extracted",
  ]);
}

/**
 * 根布局（v17 阶段 B：导航栈重构）。
 *
 * 迁移前：根布局就是 <Tabs>，app/ 下**所有**路由都被注册成 Tab（次级页只是 href:null），
 * 于是 hub → 子页只是"切 Tab"：没有 push/pop 转场、没有原生侧滑返回，
 * `router.back()` 回的是"上一个看过的 Tab"（真机表现为"返回却回到今日首页"）。
 *
 * 迁移后：根 <Stack> 包住 `(tabs)` 分组 + 全部子页 —— 子页是真正的 push，
 * 拿到原生转场 / iOS 侧滑返回 / Android 预测性返回（app.json 已开）。
 * **URL 完全不变**（`(tabs)` 是括号分组，不进路径），有 route-manifest 快照测试守住。
 */

/**
 * v17-D（R10）：启动由"硬切"改为"渐隐"。
 * - preventAutoHideAsync 让 splash 一直留到我们主动收（否则首帧之前的白/黑闪会暴露）
 * - setOptions({ fade: true, duration: 250 }) 给出 250ms 淡出（平台不支持时静默忽略）
 * - splash 底色已与首屏 canvas 同步（app.json：#F7F5F2 / 深色 #111113），所以观感是连续的一屏
 */
void SplashScreen.preventAutoHideAsync().catch(() => {});
/** S6-8：JS bundle 开始执行的时间（启动水位计时基准，写崩溃面包屑） */
const BOOT_STARTED_AT = Date.now();
/**
 * S6-8 设备分档：低端机（总内存 <3GB）首屏入场动画 / 页面转场降级。
 * 必须在**渲染前**判定并写入运行时档位，动画出口在首帧 render 时就会读它。
 * EXPO_PUBLIC_FORCE_DEVICE_TIER=low|high 可强制档位（真机灰度/调试用）。
 */
const DEVICE_TIER: DeviceTier = classifyDeviceTier({
  totalMemoryBytes: Device.totalMemory,
  forcedTier: process.env.EXPO_PUBLIC_FORCE_DEVICE_TIER,
});
setDeviceTier(DEVICE_TIER);
/**
 * v1.32.0 崩溃取证：**必须挂在模块顶层**（React 渲染之前）。
 * 若放在组件 effect 里，它会晚于子组件（ThemedShell）的 effect —— 那时新会话已经写过屏幕面包屑，
 * 甚至已经把上一份快照覆盖掉，崩溃现场就没了（首版真机上报正是这么丢的）。
 * 这里只挂 ErrorUtils / console 钩子 + 心跳 + 启动时另存崩溃现场，不渲染任何东西。
 */
installCrashCapture();
/**
 * S5-6：持久化诊断统一出口 —— 写盘 >1.5MB、恢复结果/失败都复用崩溃取证的**面包屑**通道
 * （真机 logcat + 诊断包可回溯），而不是各写一套日志。
 */
setPersistDiagnosticSink((event) => recordCrumb("persist", { kind: event.kind, message: event.message, ...event.data }));
// v1.35.0：心跳只在**前台**写（后台冻结前不必再写盘）。AppState 桥放在这里，
// 让 crash-capture.ts 保持零 react-native import（踩坑 60/89，否则单测加载不了）。
AppState.addEventListener("change", (state) => {
  setCrashCaptureAppState(state);
  // S5-6：退后台前把排队中的写盘冲刷掉（进程可能随后被系统回收，fire-and-forget 的写会丢）
  if (state !== "active") void flushPersistWrites();
});
try {
  SplashScreen.setOptions?.({ fade: true, duration: 250 });
} catch {
  // 平台不支持 setOptions：退化为默认隐藏行为，不影响功能
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1 },
    // 状态栏兜底底色：绝对定位贴顶，不参与布局（v12 P0-5；阶段 C1 边到边时移除）
    });

export default function RootLayout() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // 启动期只做「必要且轻」的事；重活（同步引擎/旧数据迁移/令牌恢复）延后到首帧之后，
  // 避免与首屏渲染抢 JS 线程（TTI 优化，见 docs/APP端设计与打包方案.md §6.3）
  /**
   * S6-8 启动水位：**等 zustand persist 恢复完成 + 首帧绘制完成**再撤 splash。
   * 为什么：persist 的 AsyncStorage 恢复是异步的，旧实现首帧就撤 → 深色模式先画一帧浅色（白闪），
   * 主题/离线队列晚一拍出现。这里用 onFinishHydration 订阅 + rAF 双条件；
   * 另有 4s 兜底（持久化卡死时不能永远白屏），超时也记面包屑便于真机复盘。
   */
  const subscribeHydration = useCallback(
    (cb: () => void) => useAppStore.persist.onFinishHydration(cb),
    []
  );
  const hasHydrated = useSyncExternalStore(
    subscribeHydration,
    () => useAppStore.persist.hasHydrated(),
    () => useAppStore.persist.hasHydrated()
  );
  const [firstFramePainted, setFirstFramePainted] = useState(false);
  const splashReleasedRef = useRef(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setFirstFramePainted(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  /**
   * 动效开关（v1.62 P2-2）：把持久化偏好应用到 theme/motion 的运行期 override，
   * 并订阅 store —— 设置页关掉后立即全 App 生效（含已挂载页面），冷启动恢复上次选择。
   * 注意只认显式 false（旧版本没有该字段时按「开」处理，不能把老用户误判成关闭）。
   */
  useEffect(() => {
    const apply = (enabled: boolean | undefined) => setMotionUserEnabled(enabled !== false);
    apply(useAppStore.getState().motionEnabled);
    return useAppStore.subscribe((state) => apply(state.motionEnabled));
  }, []);

  /**
   * 健康提醒冷启动续期（v2.8.9）：本地闹钟只排未来 7 天，
   * 每次冷启动按上次缓存的计划重排一次，避免用户不打开健康基线页就断掉提醒。
   */
  useEffect(() => {
    const timer = setTimeout(() => void rearmStoredHealthReminders(), 2500);
    return () => clearTimeout(timer);
  }, []);

  const releaseSplash = useCallback(
    (decision: StartupGateDecision) => {
      if (splashReleasedRef.current) return;
      splashReleasedRef.current = true;
      try {
        // 低端机不做淡出（少一次整屏合成），直接撤
        SplashScreen.setOptions?.({ fade: DEVICE_TIER !== "low", duration: DEVICE_TIER === "low" ? 0 : 250 });
      } catch {
        // 平台不支持 setOptions：退化为默认隐藏行为
      }
      void SplashScreen.hideAsync().catch(() => {});
      // 冷启动耗时写崩溃面包屑（真机 logcat / 诊断包可回溯）
      recordCrumb("startup", {
        phase: "splash-released",
        summary: describeStartupDecision({ decision, tier: DEVICE_TIER, hasHydrated, firstFramePainted }),
        coldStartMs: decision.waitedMs,
        release: decision.reason,
        tier: DEVICE_TIER,
        hydrated: hasHydrated,
      });
    },
    [hasHydrated, firstFramePainted]
  );

  useEffect(() => {
    if (splashReleasedRef.current) return;
    const decision = evaluateStartupGate({
      startedAt: BOOT_STARTED_AT,
      now: Date.now(),
      hasHydrated,
      firstFramePainted,
    });
    if (decision.state !== "waiting") {
      releaseSplash(decision);
      return;
    }
    // 兜底：到达 hardTimeout 后无条件放行（evaluate 会返回 timeout）
    const timer = setTimeout(() => {
      releaseSplash(
        evaluateStartupGate({
          startedAt: BOOT_STARTED_AT,
          now: Date.now(),
          hasHydrated,
          firstFramePainted,
        })
      );
    }, decision.remainingMs + 16);
    return () => clearTimeout(timer);
  }, [hasHydrated, firstFramePainted, releaseSplash]);

  useEffect(() => {
    let stopSync: (() => void) | undefined;
    let cancelled = false;
    const task = InteractionManager.runAfterInteractions(() => {
      if (cancelled) return;
      // 学习内容：从数据库拉一次（改库即生效，App 只读 + 模板渲染）；失败保持内置内容包兜底
      void hydrateLearningContent();
      // 离线优先：后台同步引擎（联网/回前台/登录后自动推送本地变更）
      stopSync = startSyncEngine();
      // 旧运动记录一次性并入 app-store（入同步队列）
      void migrateLegacySports();
      // OTA 静默检查：落盘标记（「我的」页展示「发现新版本」）
      // v11 起：有新版本时弹「应用内升级」弹层（不跳浏览器）；延后 1.5s
      void silentCheckForUpdate().then((pending) => {
        if (!pending || cancelled) return;
        setTimeout(() => {
          if (!cancelled) useUpdateStore.getState().promptFromPending(pending);
        }, 1500);
      });
      // v1.32.0：上次异常退出时问一次"要不要上传诊断包"（不静默上传）。
      // 排在升级弹层之后（2.5s），且升级弹层已可见时不抢焦点 —— 崩溃现场不会丢，
      // 用户随时可以在「设置 → 问题诊断 → 崩溃取证」里手动上传。
      setTimeout(() => {
        if (cancelled) return;
        if (useUpdateStore.getState().visible) return;
        void promptPendingCrash();
      }, 2500);
    });
    return () => {
      cancelled = true;
      task.cancel();
      stopSync?.();
    };
  }, []);

  // 登录令牌恢复：token 存于安全存储（Keychain/Keystore），启动时回填会话。
  // 带 3s 超时：ColorOS 等 ROM 的 Keystore 有已知卡顿，宁可当未登录启动，也不拖住启动链路。
  useEffect(() => {
    secureToken.loadWithTimeout(3000).then((t) => {
      const st = useAppStore.getState();
      if (t && !st.token) st.setAuth(t, st.username);
    });
  }, []);

  // 默认竖屏锁定；专注页打开时会临时解锁以支持横屏时钟模式
  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {
      // 忽略不支持锁定的设备
    });
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      {/* v4 P2：键盘适配（react-native-keyboard-controller）需要根部 Provider，
          供 BottomSheet 的键盘高度动画与 KeyboardAwareScrollView 使用 */}
      <KeyboardProvider>
        <ThemeProvider>
          <ErrorBoundary>
            <ThemedShell tier={DEVICE_TIER} />
          </ErrorBoundary>
        </ThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

/** 壳层（吃主题）：导航栈 / StatusBar / 每日背景 */
function ThemedShell({ tier }: { tier: DeviceTier }) {
  const { colors, dark } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const token = useAppStore((s) => s.token);

  // 昵称 / 头像属于会话资料：token 恢复或登录后回填，失败时保留本机缓存。
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void fetchIdentity(token).then((identity) => {
      if (!cancelled && identity) useAppStore.getState().setProfile(identity.displayName, identity.avatarUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  // 记住"上一个展示过的页面"，供 resolveBackTarget 在无栈历史时兜底（v1.22）
  const pathname = usePathname();
  useEffect(() => {
    noteScreenPath(pathname);
    // v1.32.0：崩溃取证要"最后停在哪个页面"（面包屑 + AsyncStorage 各留一份，供崩溃后参考）
    setCurrentScreen(pathname);
  }, [pathname]);
  return (
    <DailyBackground>
      {/* Android 真玻璃：整棵壳层作为 blurTarget，底部悬浮栏 / 玻璃卡才有东西可截 */}
      <BlurTargetProvider>
      {/*
        v17-C1 边到边：内容从状态栏下穿过，不再用实色底把内容"顶开"。
        只保留 barStyle —— 状态栏**图标颜色**仍由 App 内主题运行时决定，
        这正是 v12 P0-5 的根因所在：当年那条黑带来自 Android 主题的 DayNight 资源
        跟随**系统**深色（而非 App 主题），不是边到边本身的问题。
        现在两者已解耦，因此可以安全重开边到边。
        顶部留白由各页自己吃 insets（C2 折叠栏会统一收敛，本阶段不动）。
      */}
      {/* 真机黑带修复：C1 当时把 backgroundColor 一起删了，状态栏就回落到 Android 主题色（黑）——
          即使 App 是浅色主题，顶部也会出现一条黑带（正是 v12 P0-5 的同一症状）。
          backgroundColor 支持传 transparent（当时误以为没有该能力），配合 translucent 才是完整边到边：
          内容从状态栏下穿过、状态栏自身不画任何底色。图标对比度仍由 barStyle 按 App 主题决定。 */}
      <RNStatusBar translucent backgroundColor="transparent" barStyle={dark ? "light-content" : "dark-content"} />
      {/*
        导航栈：`(tabs)` 承载 5 个一级 Tab（自带底栏），其余页面都是它的 push 目标 ——
        子页天然盖住底栏（D2 期望的 iOS 层级气质），因此 useTabBarSpace() 在子页返回 0。
        contentStyle 透明是必须的：Stack 场景默认带不透明底，会盖住 DailyBackground。
      */}
      <Stack
        screenOptions={{
          headerShown: false,
          // S6-8：低端机转场降级为淡入（少一层整屏位移动画）
          animation: tier === "low" ? "fade" : "default",
          contentStyle: { backgroundColor: "transparent" },
        }}
      >
        <Stack.Screen name="(tabs)" />
        {/* 学习线 */}
        <Stack.Screen name="quiz/index" />
        <Stack.Screen name="quiz/[slug]" />
        <Stack.Screen name="quiz/408" />
        <Stack.Screen name="quiz/408-point" />
        <Stack.Screen name="quiz/chapter" />
        <Stack.Screen name="quiz/paper/[year]" />
        <Stack.Screen name="quiz/paper-session" options={{ animation: "fade_from_bottom" }} />
        <Stack.Screen name="quiz/read" />
        <Stack.Screen name="quiz/review" />
        <Stack.Screen name="quiz/session" options={{ animation: "fade_from_bottom" }} />
        <Stack.Screen name="exam-408" />
        {/* v2.9.3：408 学习法（四步闭环 + 真实数据推荐的下一步） */}
        <Stack.Screen name="exam-408-method" />
        {/* P2-3：全局搜索（本地内容库 + 408 搜索），从学习页 / 408 专区 header 进入 */}
        <Stack.Screen name="search" options={{ animation: "fade_from_bottom" }} />
        {/* v1.55：408 精读（cs408 镜像）—— 目录 + 一屏一节阅读页 */}
        <Stack.Screen name="exam-408-study" />
        <Stack.Screen name="exam-408-study-read" />
        {/* v1.55：408 演示（408card 98 个逐帧镜像）与刷卡背诵 */}
        <Stack.Screen name="exam-408-viz" />
        <Stack.Screen name="exam-408-viz-player" />
        <Stack.Screen name="exam-408-drill" />
        {/* P3-1：408 速记卡详情 / 真题详情（搜索结果与知识点页命中后进入） */}
        <Stack.Screen name="exam-408-card" options={{ title: "速记卡" }} />
        <Stack.Screen name="exam-408-question" options={{ title: "真题详情" }} />
        {/* P3-2：408 套卷历史成绩（页面由 mobile-paper 提供，这里只统一注册路由） */}
        <Stack.Screen name="exam-408-paper-history" options={{ title: "历史成绩" }} />
        <Stack.Screen name="roadmap" />
        <Stack.Screen name="tasks" />
        <Stack.Screen name="logs" />
        <Stack.Screen name="trackers" />
        {/* v1.33.0：学习统计从底部弹层升级为独立全屏页 */}
        <Stack.Screen name="study-stats" />
        <Stack.Screen name="phase/[id]" />
        {/* 职业线 */}
        <Stack.Screen name="jobs" />
        {/* P3-3A：岗位详情从弹层升级为独立路由；收藏夹独立成页 */}
        <Stack.Screen name="job-detail" options={{ title: "岗位详情" }} />
        <Stack.Screen name="jobs-favorites" options={{ title: "我的收藏" }} />
        <Stack.Screen name="market" />
        <Stack.Screen name="radar" />
        <Stack.Screen name="applications" />
        <Stack.Screen name="resume" />
        <Stack.Screen name="certificates" />
        <Stack.Screen name="interview" />
        {/* 健康线 */}
        <Stack.Screen name="habits" />
        <Stack.Screen name="workout" />
        {/* v1.47：记录/编辑训练从抽屉改为独立全屏页（动作明细太长，弹层放不下） */}
        <Stack.Screen name="workout-add" />
        <Stack.Screen name="nutrition" />
        {/* V15：添加饮食升级为全屏页（营养库搜索 + 手动记录） */}
        <Stack.Screen name="nutrition-add" options={{ animation: "slide_from_right" }} />
        {/* v2.3：睡眠详情页（评分环 / 分期 / 规律性 / 补录 / 数据源），从健康页睡眠卡进入 */}
        <Stack.Screen name="sleep" />
        {/* V15：睡眠补录升级为全屏页（自动算时长/评分） */}
        <Stack.Screen name="sleep-add" options={{ animation: "slide_from_right" }} />
        {/* v1.45：饮食趋势升级为独立全屏页（饮食/运动/训练负荷三段） */}
        <Stack.Screen name="trends" />
        <Stack.Screen name="sports-card" />
        {/* 我的 */}
        <Stack.Screen name="account-security" />
        <Stack.Screen name="domain-manager" />
        {/* 预览类：从下方淡入更像"查看器" */}
        <Stack.Screen name="resume-preview" options={{ animation: "fade_from_bottom" }} />
        <Stack.Screen name="diagnostics" options={{ animation: "fade_from_bottom" }} />
        {/* 本轮新增：岗位 3D 卡组 + 全屏沉浸式登录 */}
        <Stack.Screen name="job-deck" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="auth" options={{ animation: "fade", gestureEnabled: false }} />
        <Stack.Screen name="+not-found" />
      </Stack>
      {/* 根级快捷添加覆盖层：压在所有屏幕/底栏之上，不依赖 Modal 独立窗口 */}
      <QuickAddOverlay />
      <GlobalFocusTimer />
      <FloatingFocusTimer />
      <StudyTimeTracker />
      <UpdateSheet />
      </BlurTargetProvider>
    </DailyBackground>
  );
}
