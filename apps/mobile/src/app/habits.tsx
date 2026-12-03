import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Animated, { FadeInDown, LinearTransition } from "react-native-reanimated";
import { spacing, tabularNums, typography } from "@/theme/tokens";
import {
  RefreshControl,
  ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { ThemedIcon } from "@/components/themed-icon";
import {
  DEFAULT_HABIT_EMOJI,
  HABIT_ICON_CHOICES,
  habitIconName,
  isKnownHabitEmoji,
} from "@/lib/habit-icons";
import { EmptyState } from "@/components/empty-state";
import { SkeletonList } from "@/components/skeleton";
import { ScreenHeaderLargeTitle, ScreenHeaderStickyBar, useLargeTitleHeader } from "@/components/screen-header";
import { Card } from "@/components/card";
import { PressButton } from "@/components/press-button";
import { FloatField } from "@/components/float-field";
import { Field } from "@/components/field";
import { BottomSheet } from "@/components/bottom-sheet";
import { PressableScale } from "@/components/pressable-scale";
import { AnimatedCheckMark } from "@/components/check-mark";
import { SuccessBurst } from "@/components/success-burst";

import { useTabBarSpace } from "@/lib/use-tab-bar-space";
import { readableAccent } from "@/lib/habit-accent";
import { DURATION, useReducedMotion } from "@/lib/motion";
import { staggerDelay } from "@/lib/stagger";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme";
import { usePullRefresh } from "@/lib/use-pull-refresh";
import type { ThemeColors } from "@/theme/tokens";
import { uid, useAppStore } from "@/store/app-store";
import { getApiUrl } from "@/config";
import type { Habit, HabitLog } from "@learn-workbench/shared/schemas";
import { HABIT_TEMPLATES } from "@learn-workbench/shared/labels";
import { fromDateKey, isScheduled, toDateKey } from "@learn-workbench/shared/dates";
import { todayISOInZone } from "@learn-workbench/shared/domains";
import { computeHabitStats, habitTimeLabel, isHabitDone, normalizeHabitTime } from "@learn-workbench/shared/pure";
import { friendlyError } from "@/lib/friendly-error";
import { groupHabitsByPeriod } from "@/lib/habit-groups";
import { mergeLocalOnlyHabits } from "@/lib/habit-local-merge";
import { waitForStoreHydration } from "@/lib/store-hydration";
import { habitTaskTitle, nextHabitToggle } from "@/lib/today-plan";

/**
 * 内置习惯图标：**存储值仍是 emoji，渲染走 habitIconName 映射成开源图标**
 * （v1.44.2 去 emoji）。详见 lib/habit-icons.ts 顶部关于"为什么不动存储格式"的说明。
 */
const HABIT_ICONS = HABIT_ICON_CHOICES;

type HabitRow = Habit;


/** V3 习惯打卡（移动端）：今日 One-Tap + streak + 近 7 天条 */
export default function HabitsScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const headerScroll = useLargeTitleHeader();
  const tabBarSpace = useTabBarSpace();
  const token = useAppStore((s) => s.token);
  const tasks = useAppStore((s) => s.tasks);
  const addTask = useAppStore((s) => s.addTask);
  const renameTask = useAppStore((s) => s.renameTask);
  const setHabitLog = useAppStore((s) => s.setHabitLog);
  const removeTask = useAppStore((s) => s.removeTask);
  const addLocalHabit = useAppStore((s) => s.addLocalHabit);

  const updateLocalHabit = useAppStore((s) => s.updateLocalHabit);
  const removeLocalHabit = useAppStore((s) => s.removeLocalHabit);
  const [habits, setHabits] = useState<HabitRow[]>([]);
  const [logs, setLogs] = useState<HabitLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  /** 正在编辑的习惯 id（null = 新建） */
  const [editingId, setEditingId] = useState<number | null>(null);
  /** 长按卡片后的动作小窗（编辑 / 删除） */
  const [actionHabit, setActionHabit] = useState<HabitRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<string>(DEFAULT_HABIT_EMOJI);
  const [isBoolean, setIsBoolean] = useState(true);
  const [targetValue, setTargetValue] = useState("");
  // Bug 7c：可选时间段（HH:MM，留空 = 不限定）
  const [remindStart, setRemindStart] = useState("");
  const [remindEnd, setRemindEnd] = useState("");

  /** 业务日期（东八区）跟随分钟刷新：跨 0 点后 7 天条 / 排期判定不会停在昨天 */
  const [todayKey, setTodayKey] = useState(() => todayISOInZone());
  useEffect(() => {
    const timer = setInterval(() => setTodayKey(todayISOInZone()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const today = useMemo(() => fromDateKey(todayKey), [todayKey]);

  const headers = (): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});

  /** 首次网络失败时用 store 兜底：冷启动离线也能看到上次同步的习惯与打卡 */
  const apiHydratedRef = useRef(false);
  const hydrateFromLocal = useCallback(() => {
    if (apiHydratedRef.current) return;
    const state = useAppStore.getState();
    if (state.habits.length === 0) return;
    const localHabits = state.habits;
    setHabits(
      localHabits.map((h) => ({
        ...h,
        remindStart: h.remindStart ?? null,
        remindEnd: h.remindEnd ?? null,
      }))
    );
    const idByClient = new Map(localHabits.map((h) => [h.clientId, h.id]));
    setLogs(
      state.habitLogs.flatMap((l) => {
        const habitId = idByClient.get(l.habitClientId);
        return habitId === undefined
          ? []
          : [{ habitId, logDate: l.logDate, value: l.value, note: l.note }];
      })
    );
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await fetch(getApiUrl() + "/api/habits", { headers: headers() });
      const d = await r.json();
      if (r.ok) {
        const apiHabits: HabitRow[] = Array.isArray(d.habits) ? d.habits : [];
        const apiLogs: HabitLog[] = Array.isArray(d.logs) ? d.logs : [];
        /** 云端为准，但保留「本地新建、还没同步上云」的那部分（见 lib/habit-local-merge） */
        await waitForStoreHydration();
        const state = useAppStore.getState();
        const merged = mergeLocalOnlyHabits(apiHabits, apiLogs, state.habits, state.habitLogs);
        setHabits(merged.habits);
        setLogs(merged.logs);
        apiHydratedRef.current = true;
      } else {
        await waitForStoreHydration();
        hydrateFromLocal();
      }
    } catch {
      await waitForStoreHydration();
      hydrateFromLocal();
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, hydrateFromLocal]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const { control: pullControl } = usePullRefresh(load);

  const logMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of logs) m.set(`${l.habitId}|${l.logDate.slice(0, 10)}`, Number(l.value));
    return m;
  }, [logs]);

  /** 7 天条下面的星期缩写（日→六） */
const WEEKDAY_SHORT = ["日", "一", "二", "三", "四", "五", "六"] as const;

const last7 = useMemo(() => {
    const out: { key: string; date: Date }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      d.setDate(d.getDate() - i);
      out.push({ key: toDateKey(d), date: d });
    }
    return out;
  }, [today]);

  /** v17-D（R8）：入场错峰只在首帧做；减弱动态下完全不做 */
  const reduced = useReducedMotion();
  /** v19-M3：打卡成功的行内 ripple（按习惯 id 计数，换 key 重放 SuccessBurst） */
  const [bursts, setBursts] = useState<Record<number, number>>({});

  const toggle = async (h: HabitRow) => {
    const current = logMap.get(`${h.id}|${todayKey}`) ?? 0;
    const done = isHabitDone(h, current);
    /** 量化习惯（8 杯水 / 30 页书）点一次 +1；旧实现永远写 1，永远到不了目标 */
    const next = nextHabitToggle({
      isBoolean: h.isBoolean,
      targetValue: h.targetValue,
      value: current,
      done,
    });
    // v17-D：语义化触觉 —— 完成给 success、取消给 soft、量化 +1 给 light
    if (next.action === "clear") haptics.soft();
    else if (next.done) {
      haptics.success();
      setBursts((b) => ({ ...b, [h.id]: (b[h.id] ?? 0) + 1 }));
    } else haptics.light();
    setBusy(h.id);
    /** 有 clientId：本地写 + 入队，断网时由同步引擎补写 */
    if (h.clientId) {
      const nextValue = next.action === "clear" ? 0 : next.value;
      setHabitLog(h.clientId, todayKey, nextValue);
      setLogs((prev) => {
        const rest = prev.filter((l) => !(l.habitId === h.id && String(l.logDate).slice(0, 10) === todayKey));
        return nextValue > 0
          ? [...rest, { habitId: h.id, logDate: todayKey, value: nextValue, note: null }]
          : rest;
      });
      setBusy(null);
      return;
    }
    try {
      const r = next.action === "clear"
        ? await fetch(`${getApiUrl()}/api/habits/logs?habitId=${h.id}&date=${todayKey}`, { method: "DELETE", headers: headers() })
        : await fetch(getApiUrl() + "/api/habits/logs", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...headers() },
            body: JSON.stringify({ habitId: h.id, date: todayKey, value: next.value }),
          });
      if (r.ok) await load();
    } catch {
      Alert.alert("操作失败", "请稍后重试");
    } finally {
      setBusy(null);
    }
  };

  const submit = async () => {
    if (!name.trim()) {
      Alert.alert("请填写习惯名称");
      return;
    }
    // 时间段：要么两端都合法，要么都不传（避免半个区间）
    const s = normalizeHabitTime(remindStart);
    const e = normalizeHabitTime(remindEnd);
    if ((remindStart.trim() || remindEnd.trim()) && !(s && e)) {
      Alert.alert("时间段格式不对", "请按 07:00 / 08:00 的 24 小时制填写，或两端都留空");
      return;
    }
    /**
     * 未登录：本地优先，不走匿名 API。
     * 匿名 scope 靠 Set-Cookie 识别，React Native 的 fetch 不留 cookie，
     * 写完再 GET 拿不回同一条——旧实现因此出现「保存成功但列表还是空」。
     * 现在和任务一致：先落 store（带 clientId）+ 发件箱，登录后由 sync-engine 补写。
     */
    if (!token) {
      const payload = {
        name: name.trim(),
        icon,
        isBoolean,
        targetValue: isBoolean ? null : Number(targetValue) || null,
        remindStart: s,
        remindEnd: e,
      };
      const nextTitle = habitTaskTitle(payload.name);
      if (editingId === null) {
        const created = addLocalHabit(payload);
        if (created) {
          if (!tasks.some((t) => t.taskDate === todayKey && t.title === nextTitle)) {
            addTask(nextTitle, "review", todayKey);
          }
          setHabits((prev) => [
            ...prev,
            { ...created, remindStart: created.remindStart ?? null, remindEnd: created.remindEnd ?? null },
          ]);
        }
      } else {
        const previous = habits.find((h) => h.id === editingId);
        updateLocalHabit({ ...payload, id: editingId, clientId: previous?.clientId ?? null });
        if (previous && previous.name.trim() !== payload.name) {
          const linked = tasks.find((t) => t.taskDate === todayKey && t.title === habitTaskTitle(previous.name));
          if (linked) renameTask(linked.id, nextTitle);
        }
        setHabits((prev) => prev.map((h) => (h.id === editingId ? { ...h, ...payload } : h)));
      }
      closeSheet();
      haptics.success();
      return;
    }

    setSaving(true);
    try {
      // 有 editingId 就是编辑（PATCH），否则新建（POST）
      // 编辑走 /api/habits/{id}（PATCH），新建走集合（POST）
      const r = await fetch(getApiUrl() + "/api/habits" + (editingId === null ? "" : "/" + editingId), {
        method: editingId === null ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json", ...headers() },
        body: JSON.stringify({
          name: name.trim(),
          icon,
          isBoolean,
          targetValue: isBoolean ? null : Number(targetValue) || null,
          remindStart: s,
          remindEnd: e,
          ...(editingId === null ? { clientId: uid() } : {}),
        }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.error ?? "保存失败");
      }
      // 新建习惯时**同时**在「每日任务」里建一条同名任务（v12 P1-2「两者都要」）。
      // 走本地 store 而不是直接 POST：任务立即可见、离线可建，并带 clientId 走同一条同步链路。
      const nextTitle = habitTaskTitle(name);
      if (editingId === null) {
        const exists = tasks.some((t) => t.taskDate === todayKey && t.title === nextTitle);
        if (!exists) addTask(nextTitle, "review", todayKey);
      } else {
        const previous = habits.find((h) => h.id === editingId);
        if (previous && previous.name.trim() !== name.trim()) {
          const linked = tasks.find(
            (t) => t.taskDate === todayKey && t.title === habitTaskTitle(previous.name)
          );
          if (linked) renameTask(linked.id, nextTitle);
        }
      }
      closeSheet();
      await load();
    } catch (err) {
      Alert.alert("保存失败", friendlyError(err, "请稍后重试"));
    } finally {
      setSaving(false);
    }
  };

  /** 打开「编辑习惯」：把现有值灌进表单 */
  const openEdit = (h: HabitRow) => {
    setEditingId(h.id);
    setName(h.name);
    // 未登记过的自定义值一律回落到默认图标（渲染层由 habitIconName 兜底）
    setIcon(isKnownHabitEmoji(h.icon) ? (h.icon ?? DEFAULT_HABIT_EMOJI) : DEFAULT_HABIT_EMOJI);
    setIsBoolean(h.isBoolean);
    setTargetValue(h.targetValue === null || h.targetValue === undefined ? "" : String(h.targetValue));
    setRemindStart(h.remindStart ?? "");
    setRemindEnd(h.remindEnd ?? "");
    setSheetOpen(true);
  };

  /** 删除习惯（软删除：打卡历史保留） */
  const removeHabit = (h: HabitRow) => {
    Alert.alert("删除习惯", `确定删除「${h.name}」吗？历史打卡会保留，但不再计入统计。`, [
      { text: "取消", style: "cancel" },
      {
        text: "删除",
        style: "destructive",
        onPress: () => {
          void (async () => {
            try {
              /** 未登录 / 本地新建（id 为负）：只动本地 store 与发件箱，不请求匿名 API */
              if (!token || h.id < 0) {
                removeLocalHabit(h.id, h.clientId ?? null);
                const linkedLocal = tasks.find(
                  (t) => t.taskDate === todayKey && t.title === habitTaskTitle(h.name) && !t.done
                );
                if (linkedLocal) removeTask(linkedLocal.id);
                setHabits((prev) => prev.filter((x) => x.id !== h.id));
                setLogs((prev) => prev.filter((l) => l.habitId !== h.id));
                return;
              }
              const r = await fetch(getApiUrl() + "/api/habits/" + h.id, { method: "DELETE", headers: headers() });
              if (!r.ok) throw new Error("删除失败");
              removeLocalHabit(h.id, h.clientId ?? null);
              /** 只清理当天未完成的联动任务；已完成任务保留为当天记录 */
              const linked = tasks.find(
                (t) => t.taskDate === todayKey && t.title === habitTaskTitle(h.name) && !t.done
              );
              if (linked) removeTask(linked.id);
              await load();
            } catch (e) {
              Alert.alert("删除失败", friendlyError(e, "请稍后重试"));
            }
          })();
        },
      },
    ]);
  };

  const closeSheet = () => {
    setSheetOpen(false);
    setEditingId(null);
    setName("");
    setIcon(DEFAULT_HABIT_EMOJI);
    setIsBoolean(true);
    setTargetValue("");
    setRemindStart("");
    setRemindEnd("");
  };

  const scheduledToday = habits.filter((h) => isScheduled(h.schedule, today)).length;
  const habitGroups = useMemo(() => groupHabitsByPeriod(habits), [habits]);
  /** 分组在整体列表里的起始下标（分组最多 4 个，前缀和按不可变方式计算） */
  const groupOffsets = useMemo(
    () => habitGroups.map((_, i) => habitGroups.slice(0, i).reduce((n, g) => n + g.items.length, 0)),
    [habitGroups]
  );
  const doneToday = habits.filter((h) => {
    if (!isScheduled(h.schedule, today)) return false;
    const v = logMap.get(`${h.id}|${todayKey}`);
    return v !== undefined && isHabitDone(h, v);
  }).length;

  return (
    <View style={styles.root}>
      {/* v17-C2b：吸顶栏在滚动容器之外，下拉刷新与内容滚动都不受影响 */}
      <ScreenHeaderStickyBar title="习惯" scrollY={headerScroll.scrollY} />
      <Animated.ScrollView onScroll={headerScroll.onScroll} scrollEventThrottle={16} style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: tabBarSpace }]} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl {...pullControl} />}>
        <ScreenHeaderLargeTitle
          title="习惯"
          subtitle={
            scheduledToday === 0
              ? habits.length === 0
                ? "先建一个每天想坚持的小事"
                : "今天没有排期的习惯"
              : `今日 ${doneToday}/${scheduledToday} 已完成`
          }
        />

      <PressableScale style={styles.addBtn} haptic onPress={() => setSheetOpen(true)}>
        <ThemedIcon name="add" size={17} color={colors.primary} />
        <Text style={styles.addBtnText}>新建习惯</Text>
      </PressableScale>

      {loading ? (
        <SkeletonList count={4} />
      ) : habits.length === 0 ? (
        <>
          {/* v13 U12：空状态加暖色几何底纹（3%–7% 不透明度） */}
          <EmptyState
            icon="repeat-outline"
            title="还没有习惯"
            hint="从下方模板快速开始，或自定义一个"
            pattern="bauhaus"
          />
          <View style={styles.tplRow}>
            {HABIT_TEMPLATES.map((t) => (
              <Pressable
                key={t.name}
                style={styles.tplChip}
                onPress={() => {
                  setName(t.name);
                  setIcon(t.icon);
                  setIsBoolean(t.isBoolean);
                  setTargetValue(t.targetValue === null ? "" : String(t.targetValue));
                  setSheetOpen(true);
                }}
              >
                <View style={styles.tplInner}>
                  <ThemedIcon name={habitIconName(t.icon)} size={14} color={colors.primary} />
                  <Text style={styles.tplText}>{t.name}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </>
      ) : (
        <>
          {/* 全部完成态：当天有排期且全部打卡时给一次明确的正反馈 */}
          {scheduledToday > 0 && doneToday === scheduledToday ? (
            <View style={styles.allDone}>
              <ThemedIcon name="trophy-outline" size={18} color={colors.accentStrong} />
              <View style={styles.allDoneBody}>
                <Text style={styles.allDoneTitle}>今天的习惯全部完成</Text>
                <Text style={styles.allDoneHint}>保持节奏，明天同一时间继续</Text>
              </View>
            </View>
          ) : null}
          {habitGroups.map((group, groupIndex) => {
          const groupOffset = groupOffsets[groupIndex] ?? 0;
          // 分母只算今天排期的习惯，否则「今日不排期」的项会让分组进度永远到不了满
          const scheduledItems = group.items.filter((h) => isScheduled(h.schedule, today));
          const groupDone = scheduledItems.filter((h) => {
            const v = logMap.get(`${h.id}|${todayKey}`);
            return v !== undefined && isHabitDone(h, v);
          }).length;
          return (
            <View key={group.key} style={styles.habitGroup}>
              <View style={styles.groupHead}>
                <View style={styles.groupHeadLeft}>
                  <Text style={styles.groupTitle}>{group.label}</Text>
                  {group.range ? (
                    <Text style={styles.groupRange} numberOfLines={1}>
                      {group.range}
                    </Text>
                  ) : null}
                </View>
                <Text style={[styles.groupCount, scheduledItems.length === 0 && styles.groupCountOff]}>
                  {scheduledItems.length === 0 ? "今日无排期" : `${groupDone}/${scheduledItems.length}`}
                </Text>
              </View>
              {group.items.map((h, j) => {
              const i = groupOffset + j;
          const v = logMap.get(`${h.id}|${todayKey}`);
          const done = v !== undefined && isHabitDone(h, v);
          const st = computeHabitStats(h, logs, today);
          const scheduled = isScheduled(h.schedule, today);
          /** 守门后的强调色：老数据的空串/近白色不会再把卡片刷成白条 */
          const accent = readableAccent(h.color, colors.primary);
          return (
            <Animated.View
              key={h.id}
              entering={reduced ? undefined : FadeInDown.duration(DURATION.base).delay(staggerDelay(i))}
              layout={reduced ? undefined : LinearTransition}
            >
            <Pressable
              onLongPress={() => setActionHabit(h)}
              delayLongPress={280}
              accessibilityLabel={`${h.name}，长按可编辑或删除`}
            >
            <Card style={[styles.item, styles.itemCanvas, !scheduled && { opacity: 0.6 }]}>
              {/*
                强调色只表达状态：未打卡时左轨保持中性，今日打卡后才点亮。
                原来整张卡用 accent 铺底 + 描边 + 厚涂块 + 柔光，四层大面积上色是"丑"的主因。
              */}
              <View pointerEvents="none" style={[styles.itemRail, done && { backgroundColor: accent }]} />
              <View style={styles.itemRow}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={h.name}
                  accessibilityState={{ checked: done, disabled: busy === h.id }}
                  onPress={() => void toggle(h)}
                  disabled={busy === h.id}
                  style={[styles.check, done && { backgroundColor: accent, borderColor: accent }]}
                >
                  {busy === h.id ? (
                    <ActivityIndicator color={done ? "#fff" : colors.primary} />
                  ) : done ? (
                    /* v19-M3：静态图标换描边画勾 + 行内 ripple（与 today/tasks 同一语言） */
                    <AnimatedCheckMark checked={done} size={16} color="#ffffff" />
                  ) : (
                    <ThemedIcon name={habitIconName(h.icon)} size={17} color={colors.primary} />
                  )}
                  {bursts[h.id] ? <SuccessBurst key={bursts[h.id]} size={40} color={accent} /> : null}
                </Pressable>

                <View style={styles.itemBody}>
                  <View style={styles.itemHeadRow}>
                    <Text style={styles.itemTitle} numberOfLines={1}>{h.name}</Text>
                    {st.currentStreak > 0 ? (
                      <View style={styles.streakChip}>
                        <ThemedIcon name="flame" size={11} color={colors.accentStrong} />
                        <Text style={styles.streak}>{st.currentStreak}</Text>
                      </View>
                    ) : null}
                    {habitTimeLabel(h) ? <Text style={styles.timeBadge}>{habitTimeLabel(h)}</Text> : null}
                    {!h.isBoolean ? (
                      <Text style={styles.progressBadge}>
                        {String(v ?? 0) + "/" + String(h.targetValue ?? 1) + (h.unit ?? "")}
                      </Text>
                    ) : null}
                    {!scheduled ? <Text style={styles.muted}>今日不排期</Text> : null}
                    {done ? <Text style={[styles.doneTag, { color: accent }]}>已完成</Text> : null}
                  </View>
                  {/* 统计行改「标签 + 数值」，层次比一整句更清楚 */}
                  <View style={styles.statRow}>
                    <Text style={styles.statItem}>
                      近 7 天 <Text style={styles.statValue}>{st.weekRate}%</Text>
                    </Text>
                    <Text style={styles.statItem}>
                      近 30 天 <Text style={styles.statValue}>{st.monthRate}%</Text>
                    </Text>
                  </View>
                  {/* 7 天条做成一条有意的"轨道"：底槽 + 圆点，避免看起来像随机白条 */}
                  <View style={styles.stripTrack}>
                    <View style={styles.strip}>
                      {last7.map((d) => {
                        const dv = logMap.get(`${h.id}|${d.key}`);
                        const dDone = dv !== undefined && isHabitDone(h, dv);
                        const dSched = isScheduled(h.schedule, d.date);
                        return (
                          <View
                            key={d.key}
                            style={[
                              styles.stripDot,
                              dDone ? { backgroundColor: accent } : dSched ? styles.stripDotOff : styles.stripDotSkip,
                            ]}
                          />
                        );
                      })}
                    </View>
                  </View>
                  {/* 星期标签：让 7 天条能被读懂，而不是一排无意义的小点 */}
                  <View style={styles.stripLabels}>
                    {last7.map((d) => (
                      <Text key={d.key} style={styles.stripLabel}>
                        {WEEKDAY_SHORT[d.date.getDay()]}
                      </Text>
                    ))}
                  </View>
                </View>
              </View>
            </Card>
            </Pressable>
            </Animated.View>
          );
              })}
            </View>
          );
          })}
        </>
      )}

      {/* 长按卡片：编辑 / 删除（v12 P1-2） */}
      <BottomSheet
        visible={actionHabit !== null}
        onClose={() => setActionHabit(null)}
        title={actionHabit?.name ?? "习惯"}
      >
        <View style={styles.actionSheet}>
          <Pressable
            style={styles.actionRow}
            accessibilityLabel="编辑习惯"
            onPress={() => {
              const h = actionHabit;
              setActionHabit(null);
              if (h) openEdit(h);
            }}
          >
            <ThemedIcon name="create-outline" size={18} color={colors.primary} />
            <Text style={styles.actionText}>编辑</Text>
            <ThemedIcon name="chevron-forward" size={16} color={colors.textFaint} />
          </Pressable>
          <Pressable
            style={styles.actionRow}
            accessibilityLabel="删除习惯"
            onPress={() => {
              const h = actionHabit;
              setActionHabit(null);
              if (h) removeHabit(h);
            }}
          >
            <ThemedIcon name="trash-outline" size={18} color={colors.danger} />
            <Text style={[styles.actionText, { color: colors.danger }]}>删除</Text>
            <ThemedIcon name="chevron-forward" size={16} color={colors.textFaint} />
          </Pressable>
        </View>
      </BottomSheet>

      <BottomSheet visible={sheetOpen} onClose={closeSheet} title={editingId === null ? "新建习惯" : "编辑习惯"} height="86%">
        <View style={styles.form}>
          {/* 图标选择器：内置 ~24 个常用图标，点选高亮（v2.0.1：无障碍文案用 label，不再读 emoji） */}
          <Text style={styles.label}>图标</Text>
          <View style={styles.iconGrid}>
            {HABIT_ICONS.map((ic) => (
              <Pressable
                key={ic.emoji}
                accessibilityLabel={ic.label}
                onPress={() => setIcon(ic.emoji)}
                style={[styles.iconCell, icon === ic.emoji && styles.iconCellActive]}
              >
                <ThemedIcon name={ic.name} size={20} color={icon === ic.emoji ? colors.primary : colors.textMuted} />
              </Pressable>
            ))}
          </View>

          {/* v13 U6：浮动标签输入框（技法参考 uiverse.io/Li-Deheng/tiny-chicken-50, MIT） */}
          <FloatField label="名称" value={name} onChangeText={setName} placeholder="例如：饮水 / 早睡" />

          <Text style={styles.label}>类型</Text>
          <View style={styles.kindRow}>
            <Pressable onPress={() => setIsBoolean(true)} style={[styles.kindChip, isBoolean && styles.kindChipActive]}>
              <Text style={[styles.kindChipText, isBoolean && styles.kindChipTextActive]}>打卡型</Text>
            </Pressable>
            <Pressable onPress={() => setIsBoolean(false)} style={[styles.kindChip, !isBoolean && styles.kindChipActive]}>
              <Text style={[styles.kindChipText, !isBoolean && styles.kindChipTextActive]}>量化型</Text>
            </Pressable>
          </View>
          {!isBoolean ? (
            <Field label="目标值" value={targetValue} onChangeText={setTargetValue} keyboardType="numeric" placeholder="8" />
          ) : null}

          {/* 可选时间段：只存 + 展示（决策 D5：本期不发本地通知） */}
          <Text style={styles.label}>时间段（可选）</Text>
          <View style={styles.timeRow}>
            <Field
              value={remindStart}
              onChangeText={setRemindStart}
              placeholder="07:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              containerStyle={styles.timeField}
            />
            <Text style={styles.timeDash}>–</Text>
            <Field
              value={remindEnd}
              onChangeText={setRemindEnd}
              placeholder="08:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              containerStyle={styles.timeField}
            />
          </View>
          <Text style={styles.muted}>留空表示不限定时间；本期只做记录与展示，不会触发提醒。</Text>

          {/* v13 U5：主 CTA 用按压反馈按钮（按下 0.97 + loading 文案切换） */}
          <PressButton
            label="保存习惯"
            loadingLabel="保存中…"
            loading={saving}
            icon="checkmark-circle-outline"
            onPress={() => void submit()}
          />
        </View>
      </BottomSheet>
      </Animated.ScrollView>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1 },
  scroll: { flex: 1, backgroundColor: "transparent" },
    content: { padding: 16, gap: 12 },
    habitGroup: { gap: 10, marginTop: 2 },
    groupHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingHorizontal: 2,
      marginTop: spacing.xs,
    },
    groupHeadLeft: { flexDirection: "row", alignItems: "baseline", gap: 8, flexShrink: 1 },
    groupTitle: { ...typography.section, color: colors.text },
    groupRange: { ...typography.meta, color: colors.textMuted, flexShrink: 1 },
    groupCount: { ...typography.meta, color: colors.textMuted, ...tabularNums },
    groupCountOff: { ...typography.micro, color: colors.textMuted },
    addBtn: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.primarySoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
    addBtnText: { ...typography.callout, color: colors.primary, fontWeight: "800" },
    loading: { marginTop: 24, alignSelf: "center" },
    empty: { ...typography.callout, color: colors.textSecondary, textAlign: "center", paddingVertical: 8 },
    tplRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    tplChip: { backgroundColor: colors.surfaceMuted, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: colors.border },
    tplInner: { flexDirection: "row", alignItems: "center", gap: 6 },
    tplText: { ...typography.caption, color: colors.text },
    item: { gap: 10 },
    itemRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    // 中性卡面 + 仅状态用的左侧细轨（强调色不做大面积铺色）
    itemCanvas: { overflow: "hidden", paddingLeft: 14 },
    itemRail: {
      position: "absolute",
      left: 0,
      top: 14,
      bottom: 14,
      width: 3,
      borderTopRightRadius: 999,
      borderBottomRightRadius: 999,
      backgroundColor: colors.border,
    },
    doneTag: { ...typography.micro, fontWeight: "800" },
    actionSheet: { gap: 10 },
    actionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceStrong,
      paddingHorizontal: 14,
      paddingVertical: 14,
    },
    actionText: { ...typography.callout, flex: 1, fontWeight: "700", color: colors.text },
    check: { width: 44, height: 44, borderRadius: 16, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceMuted },
    itemBody: { flex: 1, minWidth: 0, gap: 2 },
    itemHeadRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    itemTitle: {
      ...typography.headline,
      color: colors.text,
      flexShrink: 1,
    },
    streakChip: { flexDirection: "row", alignItems: "center", gap: 2 },
    streak: { ...typography.caption, fontWeight: "800", color: colors.accentStrong },
    timeBadge: { ...typography.micro, fontWeight: "700", color: colors.primary, backgroundColor: colors.primarySoft, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
    muted: { ...typography.micro, color: colors.textMuted },
    progressBadge: {
      ...typography.micro,
      fontWeight: "800",
      color: colors.primary,
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 999,
      overflow: "hidden",
    },
    statRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 2 },
    statItem: { ...typography.micro, color: colors.textMuted },
    statValue: { ...typography.caption, fontWeight: "800", color: colors.text },
    stripTrack: {
      alignSelf: "flex-start",
      marginTop: 6,
      borderRadius: 999,
      backgroundColor: colors.surfaceMuted,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      paddingHorizontal: 8,
      paddingVertical: 6,
    },
    strip: { flexDirection: "row", gap: 4 },
    stripLabels: { flexDirection: "row", gap: 4, paddingHorizontal: 8, marginTop: 3 },
    allDone: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.accentSoft,
      backgroundColor: colors.accentSoft,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    allDoneBody: { flex: 1, minWidth: 0, gap: 2 },
    allDoneTitle: { ...typography.callout, fontWeight: "800", color: colors.text },
    allDoneHint: { ...typography.micro, color: colors.textMuted },
    stripLabel: { width: 16, textAlign: "center", fontSize: 9, color: colors.textFaint },
    stripDot: { height: 6, width: 16, borderRadius: 999, backgroundColor: colors.border },
    stripDotOff: { backgroundColor: colors.borderStrong },
    stripDotSkip: { backgroundColor: "transparent", borderWidth: 1, borderColor: colors.border },
    form: { gap: 10, paddingTop: 6 },
    label: { ...typography.caption, fontWeight: "700", color: colors.textMuted },
    iconGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    iconCell: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.border,
    },
    iconCellActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary, borderWidth: 2 },
    timeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    timeField: { flex: 1, minWidth: 0 },
    timeDash: { fontSize: 16, color: colors.textMuted },
    kindRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    kindChip: { borderRadius: 999, paddingHorizontal: 13, paddingVertical: 7, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border },
    kindChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    kindChipText: { ...typography.caption, fontWeight: "700", color: colors.textMuted },
    kindChipTextActive: { color: "#ffffff" },
    input: { backgroundColor: colors.surfaceMuted, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, ...typography.callout, color: colors.text },
    primaryBtn: { backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 12, alignItems: "center", marginTop: 4 },
    primaryBtnText: { ...typography.callout, color: "#fff", fontWeight: "800" },
  });