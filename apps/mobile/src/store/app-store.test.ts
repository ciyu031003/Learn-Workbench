import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn().mockResolvedValue(null),
  setItemAsync: vi.fn().mockResolvedValue(undefined),
  deleteItemAsync: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
    removeItem: vi.fn().mockResolvedValue(undefined),
  },
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { toDateKey } from "@learn-workbench/shared";
import { PENDING_QUEUE_LIMIT } from "@/lib/persist-core";
import { HEAVY_STORAGE_KEY, LIGHT_STORAGE_KEY, __resetPersistRuntimeForTests, flushPersistWrites } from "@/lib/persist";
import { selectForeignPendingChanges, useAppStore, type SyncChange } from "./app-store";

const change = (partial: Partial<SyncChange> & { entityType: SyncChange["entityType"]; entityId: string }): SyncChange => ({
  operation: "UPDATE",
  version: 1,
  payload: null,
  updatedAt: "2026-08-13T10:00:00.000Z",
  ...partial,
});

beforeEach(() => {
  __resetPersistRuntimeForTests();
  vi.mocked(AsyncStorage.setItem).mockClear();
  vi.mocked(AsyncStorage.getItem).mockClear();
  useAppStore.getState().resetAll();
});

describe("local mutations queue pending changes", () => {
  it("toggleTopic flips progress and enqueues an UPDATE", () => {
    const s = useAppStore.getState();
    s.toggleTopic(42);
    const after = useAppStore.getState();
    expect(after.progress[42]).toMatchObject({ topicId: 42, done: true });
    expect(after.pendingChanges[0]).toMatchObject({
      entityType: "progress",
      entityId: "42",
      operation: "UPDATE",
      payload: { topicId: 42, done: true },
    });
    useAppStore.getState().toggleTopic(42);
    expect(useAppStore.getState().progress[42].done).toBe(false);
  });

  it("addTask enqueues CREATE and toggleTaskDone enqueues UPDATE", () => {
    useAppStore.getState().addTask("学 React", "study");
    const s = useAppStore.getState();
    const task = s.tasks[0];
    expect(task.clientId).toBeTruthy();
    expect(task.title).toBe("学 React");
    expect(s.pendingChanges[0]).toMatchObject({ entityType: "tasks", operation: "CREATE", entityId: task.clientId });

    useAppStore.getState().toggleTaskDone(task.id);
    const after = useAppStore.getState();
    expect(after.tasks[0].done).toBe(true);
    expect(after.pendingChanges[0]).toMatchObject({
      entityType: "tasks",
      entityId: task.clientId,
      operation: "UPDATE",
      payload: expect.objectContaining({ done: true }),
    });
  });

  it("removeTask 删除本地任务并排队 DELETE", () => {
    useAppStore.getState().addTask("临时任务", "study");
    const task = useAppStore.getState().tasks.find((x) => x.title === "临时任务");
    if (!task) throw new Error("task not created");

    useAppStore.getState().removeTask(task.id);
    const after = useAppStore.getState();
    expect(after.tasks.some((x) => x.id === task.id)).toBe(false);
    expect(after.pendingChanges[0]).toMatchObject({
      entityType: "tasks",
      entityId: task.clientId,
      operation: "DELETE",
      payload: null,
    });
  });

  it("setHabitLog 本地 upsert / 清零都进入 habitLogs 队列", () => {
    useAppStore.getState().setHabitLog("habit-1", "2026-12-04", 2, "两杯水");
    const after = useAppStore.getState();
    expect(after.habitLogs[0]).toMatchObject({
      entityId: "habit-1|2026-12-04",
      habitClientId: "habit-1",
      logDate: "2026-12-04",
      value: 2,
      note: "两杯水",
    });
    expect(after.pendingChanges[0]).toMatchObject({
      entityType: "habitLogs",
      entityId: "habit-1|2026-12-04",
      operation: "UPDATE",
      payload: expect.objectContaining({ value: 2, note: "两杯水" }),
    });

    useAppStore.getState().setHabitLog("habit-1", "2026-12-04", 0);
    const cleared = useAppStore.getState();
    expect(cleared.habitLogs).toHaveLength(0);
    expect(cleared.pendingChanges[0]).toMatchObject({
      entityType: "habitLogs",
      entityId: "habit-1|2026-12-04",
      operation: "DELETE",
      payload: null,
    });
  });

  it("addLocalHabit 本地建习惯：负临时 id + clientId + habits CREATE 发件箱", () => {
    const created = useAppStore.getState().addLocalHabit({
      name: "  晨跑  ",
      icon: "🏃",
      isBoolean: false,
      targetValue: 3,
      unit: "km",
      remindStart: "07:00",
      remindEnd: "08:00",
    });
    if (!created) throw new Error("habit not created");
    expect(created.id).toBeLessThan(0);
    expect(created.name).toBe("晨跑");
    expect(created.clientId).toBeTruthy();
    expect(created.schedule).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(created.remindStart).toBe("07:00");

    const s = useAppStore.getState();
    expect(s.habits).toHaveLength(1);
    expect(s.pendingChanges[0]).toMatchObject({
      entityType: "habits",
      entityId: created.clientId,
      operation: "CREATE",
      payload: expect.objectContaining({ name: "晨跑", remindStart: "07:00", targetValue: 3 }),
    });

    // 名称为空不建，返回 null，也不产生队列
    expect(useAppStore.getState().addLocalHabit({ name: "   " })).toBeNull();
    expect(useAppStore.getState().pendingChanges).toHaveLength(1);
  });

  it("updateLocalHabit 按 clientId 改名并排队 UPDATE，removeLocalHabit 排队 DELETE", () => {
    const created = useAppStore.getState().addLocalHabit({ name: "喝水" });
    if (!created) throw new Error("habit not created");
    useAppStore.getState().setHabitLog(created.clientId!, "2026-12-04", 3);

    useAppStore.getState().updateLocalHabit({
      id: created.id,
      clientId: created.clientId,
      name: "喝水 8 杯",
      remindStart: "09:00",
    });
    const updated = useAppStore.getState();
    expect(updated.habits[0]).toMatchObject({ name: "喝水 8 杯", remindStart: "09:00" });
    expect(updated.pendingChanges[0]).toMatchObject({
      entityType: "habits",
      entityId: created.clientId,
      operation: "UPDATE",
      payload: expect.objectContaining({ name: "喝水 8 杯" }),
    });

    useAppStore.getState().removeLocalHabit(created.id, created.clientId);
    const removed = useAppStore.getState();
    expect(removed.habits).toHaveLength(0);
    expect(removed.habitLogs).toHaveLength(0);
    expect(removed.pendingChanges[0]).toMatchObject({
      entityType: "habits",
      entityId: created.clientId,
      operation: "DELETE",
      payload: null,
    });
  });

  it("addTask 支持业务日期，renameTask 改名并排队同步", () => {
    useAppStore.getState().addTask("[习惯] 阅读", "review", "2026-12-03");
    const task = useAppStore.getState().tasks.find((t) => t.title === "[习惯] 阅读");
    expect(task?.taskDate).toBe("2026-12-03");

    if (!task) throw new Error("task not created");
    useAppStore.getState().renameTask(task.id, "  [习惯] 深读  ");
    const after = useAppStore.getState();
    expect(after.tasks.find((t) => t.id === task.id)?.title).toBe("[习惯] 深读");
    expect(after.pendingChanges[0]).toMatchObject({
      entityType: "tasks",
      entityId: task.clientId,
      operation: "UPDATE",
      payload: expect.objectContaining({ title: "[习惯] 深读" }),
    });

    // 同名不改：不应再排一条无意义 UPDATE
    const count = after.pendingChanges.length;
    useAppStore.getState().renameTask(task.id, "[习惯] 深读");
    expect(useAppStore.getState().pendingChanges).toHaveLength(count);
  });

  it("checkinToday is idempotent", () => {
    useAppStore.getState().checkinToday();
    const after1 = useAppStore.getState();
    expect(after1.checkins).toHaveLength(1);
    const firstChange = after1.pendingChanges.length;
    useAppStore.getState().checkinToday();
    expect(useAppStore.getState().checkins).toHaveLength(1);
    expect(useAppStore.getState().pendingChanges.length).toBe(firstChange);
  });

  it("addSession enqueues a session and bumps the task focusMinutes", () => {
    useAppStore.getState().addTask("专注", "study");
    const task = useAppStore.getState().tasks[0];
    useAppStore.getState().addSession(task.id, 1500);
    const s = useAppStore.getState();
    expect(s.sessions).toHaveLength(1);
    expect(s.sessions[0].durationSeconds).toBe(1500);
    expect(s.tasks[0].focusMinutes).toBe(25);
    expect(s.pendingChanges.some((c) => c.entityType === "sessions")).toBe(true);
    expect(s.pendingChanges.some((c) => c.entityType === "tasks" && c.payload?.focusMinutes === 25)).toBe(true);
  });

  /**
   * v5 P2-1：学习内容写进 `focus_sessions.tag`（零迁移、零协议改动）。
   * 空/纯空白必须落成 null，否则统计里会出现空的「未分类」以外的伪内容。
   */
  it("addSession 带 label 时写入 tag，空/纯空白落成 null", () => {
    const st = useAppStore.getState();
    st.addSession(null, 1500, "英语读写");
    st.addSession(null, 600, "   ");
    st.addSession(null, 300);
    const sessions = useAppStore.getState().sessions;
    expect(sessions.map((s) => s.tag)).toEqual(["英语读写", null, null]);

    // 同步载荷必须带上 tag（服务端白名单已支持，无需改协议）
    const createChanges = useAppStore
      .getState()
      .pendingChanges.filter((c) => c.entityType === "sessions" && c.operation === "CREATE");
    expect(createChanges).toHaveLength(3);
    expect(createChanges.map((c) => (c.payload as { tag?: string | null }).tag)).toEqual([
      null,
      null,
      "英语读写",
    ]);
  });

  it("addGithub/removeGithub and addCustomTopic/removeCustomTopic enqueue changes", () => {
    useAppStore.getState().addGithub("repo", "https://x", "c");
    const g = useAppStore.getState().github[0];
    expect(useAppStore.getState().pendingChanges[0]).toMatchObject({ entityType: "github", operation: "CREATE" });
    useAppStore.getState().removeGithub(g.id);
    expect(useAppStore.getState().pendingChanges[0]).toMatchObject({ entityType: "github", operation: "DELETE" });

    useAppStore.getState().addCustomTopic(1, "自定义", null);
    const t = useAppStore.getState().customTopics[0];
    expect(useAppStore.getState().pendingChanges[0]).toMatchObject({ entityType: "customTopics", operation: "CREATE" });
    useAppStore.getState().removeCustomTopic(t.id);
    expect(useAppStore.getState().pendingChanges[0]).toMatchObject({ entityType: "customTopics", operation: "DELETE" });
  });

  it("addSport resolves SPORT_CATALOG item and enqueues exerciseLogs CREATE with seconds payload", () => {
    useAppStore.getState().addSport("basketball", 30);
    const s = useAppStore.getState();
    expect(s.sports).toHaveLength(1);
    const rec = s.sports[0];
    expect(rec).toMatchObject({ sportKey: "basketball", name: "篮球", type: "BALL", minutes: 30 });
    expect(s.pendingChanges[0]).toMatchObject({
      entityType: "exerciseLogs",
      operation: "CREATE",
      entityId: rec.clientId,
      payload: { type: "BALL", typeLabel: "篮球", durationSeconds: 1800, source: "MANUAL" },
    });
  });

  it("addSport rejects unknown sport keys", () => {
    useAppStore.getState().addSport("not-a-sport", 30);
    expect(useAppStore.getState().sports).toHaveLength(0);
    expect(useAppStore.getState().pendingChanges).toHaveLength(0);
  });

  it("removeSport enqueues exerciseLogs DELETE", () => {
    useAppStore.getState().addSport("run", 25);
    const rec = useAppStore.getState().sports[0];
    useAppStore.getState().clearPendingChanges();
    useAppStore.getState().removeSport(rec.clientId);
    const s = useAppStore.getState();
    expect(s.sports).toHaveLength(0);
    expect(s.pendingChanges[0]).toMatchObject({ entityType: "exerciseLogs", operation: "DELETE", entityId: rec.clientId });
  });

  it("importLegacySports converts old records and enqueues sync, idempotent per record", () => {
    useAppStore.getState().importLegacySports([
      { sportKey: "cycling", minutes: 40, createdAt: "2026-09-01T08:00:00.000Z" },
      { sportKey: "legacy-gone", minutes: 10, createdAt: "2026-09-01T08:05:00.000Z" },
    ]);
    const s = useAppStore.getState();
    expect(s.sports).toHaveLength(1);
    expect(s.sports[0]).toMatchObject({ sportKey: "cycling", name: "骑行", type: "AEROBIC", minutes: 40 });
    expect(s.pendingChanges.filter((c) => c.entityType === "exerciseLogs")).toHaveLength(1);

    // 再次导入同一条（同 key + createdAt）不重复
    useAppStore.getState().importLegacySports([
      { sportKey: "cycling", minutes: 40, createdAt: "2026-09-01T08:00:00.000Z" },
    ]);
    expect(useAppStore.getState().sports).toHaveLength(1);
  });

  /**
   * v1.45：趋势页「补录运动」写任意日期。
   * 既有 addSport / addSportSeconds 语义不动（createdAt = now），这里只验证新 action：
   * 日期归到所选本地日的正午，payload 与 addSport 同构。
   */
  it("addSportAt 补录指定日期：createdAt 归到当天本地正午，payload 与 addSport 同构", () => {
    useAppStore.getState().addSportAt("yoga", 45, "2026-09-10");
    const s = useAppStore.getState();
    expect(s.sports).toHaveLength(1);
    const rec = s.sports[0];
    expect(rec).toMatchObject({ sportKey: "yoga", name: "瑜伽", type: "STRETCH", minutes: 45 });
    expect(toDateKey(new Date(rec.createdAt))).toBe("2026-09-10");
    expect(new Date(rec.createdAt).getHours()).toBe(12);
    expect(s.pendingChanges[0]).toMatchObject({
      entityType: "exerciseLogs",
      operation: "CREATE",
      entityId: rec.clientId,
      payload: {
        type: "STRETCH",
        typeLabel: "瑜伽",
        durationSeconds: 2700,
        source: "MANUAL",
        startedAt: rec.createdAt,
      },
    });
  });

  it("addSportAt 未知项目 / 非法日期不写入也不排同步", () => {
    useAppStore.getState().addSportAt("not-a-sport", 30, "2026-09-10");
    useAppStore.getState().addSportAt("run", 30, "not-a-date");
    expect(useAppStore.getState().sports).toHaveLength(0);
    expect(useAppStore.getState().pendingChanges).toHaveLength(0);
  });
});

describe("applyRemoteChanges", () => {
  it("upserts progress, tasks, sessions, logs, github, customTopics and checkins", () => {
    const s = useAppStore.getState();
    s.addTask("旧任务", "study");
    const existing = useAppStore.getState().tasks[0];
    useAppStore.getState().clearPendingChanges();

    useAppStore.getState().applyRemoteChanges([
      change({ entityType: "progress", entityId: "7", payload: { topicId: 7, done: true, note: "n", updatedAt: "2026-08-13T10:00:00.000Z" } }),
      change({ entityType: "tasks", entityId: existing.clientId!, payload: { id: 999, taskDate: "2026-08-13", title: "远端更新", phaseId: null, topicId: null, taskType: "review", done: true, focusMinutes: 10, sortOrder: 0 } }),
      change({ entityType: "tasks", entityId: "c-new", payload: { taskDate: "2026-08-13", title: "新任务", phaseId: null, topicId: null, taskType: "study", done: false, focusMinutes: 0, sortOrder: 1 } }),
      change({ entityType: "sessions", entityId: "c-s1", payload: { startedAt: "2026-08-13T09:00:00.000Z", endedAt: null, durationSeconds: 900, tag: null } }),
      change({ entityType: "checkins", entityId: "2026-08-13", payload: { checkinDate: "2026-08-13", note: null } }),
      change({ entityType: "logs", entityId: "c-l1", payload: { kind: "review", title: "周复盘", content: "内容", createdAt: "2026-08-13T09:00:00.000Z", updatedAt: "2026-08-13T09:00:00.000Z" } }),
      change({ entityType: "github", entityId: "c-g1", payload: { title: "GH", url: "u", content: "c" } }),
      change({ entityType: "customTopics", entityId: "c-t1", payload: { phaseId: 1, title: "CT", summary: null } }),
      change({ entityType: "exerciseLogs", entityId: "c-sp1", payload: { type: "BALL", typeLabel: "篮球", durationSeconds: 1800, source: "MANUAL", startedAt: "2026-08-13T09:00:00.000Z" } }),
    ]);

    const after = useAppStore.getState();
    expect(after.progress[7]).toMatchObject({ topicId: 7, done: true, note: "n" });
    expect(after.tasks).toHaveLength(2);
    expect(after.tasks.find((t) => t.clientId === existing.clientId)).toMatchObject({ title: "远端更新", taskType: "review", done: true, focusMinutes: 10 });
    expect(after.tasks.some((t) => t.clientId === "c-new" && t.title === "新任务")).toBe(true);
    expect(after.sessions[0]).toMatchObject({ clientId: "c-s1", durationSeconds: 900 });
    expect(after.checkins).toContain("2026-08-13");
    expect(after.logs[0]).toMatchObject({ clientId: "c-l1", kind: "review", title: "周复盘" });
    expect(after.github[0]).toMatchObject({ clientId: "c-g1", title: "GH" });
    expect(after.customTopics[0]).toMatchObject({ clientId: "c-t1", phaseId: 1, title: "CT" });
    expect(after.sports[0]).toMatchObject({ clientId: "c-sp1", sportKey: "basketball", name: "篮球", type: "BALL", minutes: 30 });
  });

  it("applies DELETE for every entity type using clientId or srv- fallback", () => {
    useAppStore.setState({
      progress: { 3: { topicId: 3, done: true, note: null, updatedAt: "x" } },
      tasks: [
        { id: 1, clientId: "c-1", taskDate: "2026-08-13", title: "a", phaseId: null, topicId: null, taskType: "study", careerKey: "ict", done: false, focusMinutes: 0, sortOrder: 0 },
        { id: 2, taskDate: "2026-08-13", title: "srv", phaseId: null, topicId: null, taskType: "study", careerKey: "ict", done: false, focusMinutes: 0, sortOrder: 1 },
      ],
      sessions: [{ id: 9, clientId: "c-9", taskId: null, startedAt: "x", endedAt: null, durationSeconds: 0, tag: null }],
      checkins: ["2026-08-12"],
      logs: [{ id: 4, clientId: "c-4", kind: "review", title: "l", content: "", createdAt: "x", updatedAt: "x" }],
      github: [{ id: 5, clientId: "c-5", title: "g", url: null, content: null }],
      customTopics: [{ id: 6, clientId: "c-6", phaseId: 1, title: "t", summary: null }],
      sports: [{ id: 8, clientId: "c-8", sportKey: "run", name: "跑步", type: "AEROBIC", minutes: 30, createdAt: "x" }],
    });

    useAppStore.getState().applyRemoteChanges([
      change({ entityType: "progress", entityId: "3", operation: "DELETE" }),
      change({ entityType: "tasks", entityId: "c-1", operation: "DELETE" }),
      change({ entityType: "tasks", entityId: "srv-2", operation: "DELETE" }),
      change({ entityType: "sessions", entityId: "c-9", operation: "DELETE" }),
      change({ entityType: "checkins", entityId: "2026-08-12", operation: "DELETE" }),
      change({ entityType: "logs", entityId: "c-4", operation: "DELETE" }),
      change({ entityType: "github", entityId: "c-5", operation: "DELETE" }),
      change({ entityType: "customTopics", entityId: "c-6", operation: "DELETE" }),
      change({ entityType: "exerciseLogs", entityId: "c-8", operation: "DELETE" }),
    ]);

    const after = useAppStore.getState();
    expect(after.progress[3]).toBeUndefined();
    expect(after.tasks).toEqual([]);
    expect(after.sessions).toEqual([]);
    expect(after.checkins).toEqual([]);
    expect(after.logs).toEqual([]);
    expect(after.github).toEqual([]);
    expect(after.customTopics).toEqual([]);
    expect(after.sports).toEqual([]);
  });

  it("lets newer local pending changes win (LWW)", () => {
    const localPending: SyncChange = change({
      entityType: "progress",
      entityId: "1",
      updatedAt: "2026-08-13T11:00:00.000Z",
      payload: { topicId: 1, done: true, note: null },
    });
    useAppStore.setState({ pendingChanges: [localPending] });

    // remote is older -> skipped
    useAppStore.getState().applyRemoteChanges([
      change({ entityType: "progress", entityId: "1", updatedAt: "2026-08-13T09:00:00.000Z", payload: { topicId: 1, done: false, note: "old" } }),
    ]);
    expect(useAppStore.getState().progress[1]).toBeUndefined();

    // remote is newer -> applied
    useAppStore.getState().applyRemoteChanges([
      change({ entityType: "progress", entityId: "1", updatedAt: "2026-08-13T12:00:00.000Z", payload: { topicId: 1, done: false, note: "new" } }),
    ]);
    expect(useAppStore.getState().progress[1]).toMatchObject({ done: false, note: "new" });
  });
});

describe("clearPendingChanges / setLastSyncedAt / resetAll", () => {
  it("clears pending changes", () => {
    useAppStore.getState().toggleTopic(1);
    expect(useAppStore.getState().pendingChanges.length).toBeGreaterThan(0);
    useAppStore.getState().clearPendingChanges();
    expect(useAppStore.getState().pendingChanges).toEqual([]);
  });

  it("removes only the sent batch when one is passed (batched push)", () => {
    const s = useAppStore.getState();
    s.toggleTopic(1);
    s.toggleTopic(2);
    const pending = useAppStore.getState().pendingChanges;
    expect(pending.length).toBe(2);
    s.clearPendingChanges([pending[0]]);
    const rest = useAppStore.getState().pendingChanges;
    expect(rest).toHaveLength(1);
    expect(rest).not.toContain(pending[0]);
    expect(rest).toContain(pending[1]);
  });

  it("sets lastSyncedAt", () => {
    useAppStore.getState().setLastSyncedAt("2026-08-13T10:00:00.000Z");
    expect(useAppStore.getState().lastSyncedAt).toBe("2026-08-13T10:00:00.000Z");
  });
});

describe("B5 幂等键", () => {
  it("每条 pending change 携带稳定且唯一的 changeId", () => {
    const s = useAppStore.getState();
    s.addTask("任务一", "study");
    s.addTask("任务二", "study");
    const changes = useAppStore.getState().pendingChanges;
    expect(changes).toHaveLength(2);
    expect(changes[0].changeId).toBeTruthy();
    expect(changes[1].changeId).toBeTruthy();
    expect(changes[0].changeId).not.toBe(changes[1].changeId);
  });
});


describe("S1-6 换账号本地清理（ownerUserId）", () => {
  it("A 写 2 条 pending -> 登出 -> B 登录 -> 待推送队列为空", () => {
    const st = useAppStore.getState();
    st.setAuth("token-a", "alice");
    st.addTask("A 的任务", "study");
    st.toggleTopic(11);
    expect(useAppStore.getState().pendingChanges).toHaveLength(2);
    // 每条变更都带上写入时的账号归属
    expect(useAppStore.getState().pendingChanges.every((c) => c.ownerUserId === "alice")).toBe(true);

    // 偏好（主题 / 边缘横滑 / deviceId）在登出后必须保留
    st.setThemeMode("dark");
    st.setEdgeSwipeEnabled(true);
    const deviceId = useAppStore.getState().deviceId;

    useAppStore.getState().resetForLogout();

    const out = useAppStore.getState();
    expect(out.pendingChanges).toEqual([]); // syncPush 读的就是这个队列：空队列直接返回，不再发请求
    expect(out.tasks).toEqual([]);
    expect(out.logs).toEqual([]);
    expect(out.sessions).toEqual([]);
    expect(out.checkins).toEqual([]);
    expect(out.progress).toEqual({});
    expect(out.sports).toEqual([]);
    expect(out.token).toBeNull();
    expect(out.username).toBeNull();
    expect(out.ownerUserId).toBeNull();
    expect(out.themeMode).toBe("dark");
    expect(out.edgeSwipeEnabled).toBe(true);
    expect(out.deviceId).toBe(deviceId);

    // B 登录后：没有 A 的任何待推送条目
    useAppStore.getState().setAuth("token-b", "bob");
    expect(useAppStore.getState().ownerUserId).toBe("bob");
    expect(useAppStore.getState().pendingChanges).toEqual([]);
  });

  it("没走登出就直接换账号（崩溃/令牌失效）：旧账号 pending 被识别为 foreign", () => {
    const st = useAppStore.getState();
    st.setAuth("token-a", "alice");
    st.addTask("A 任务 1", "study");
    st.addTask("A 任务 2", "study");
    expect(useAppStore.getState().pendingChanges).toHaveLength(2);

    useAppStore.getState().setAuth("token-b", "bob");
    const foreign = selectForeignPendingChanges(
      useAppStore.getState().pendingChanges,
      useAppStore.getState().ownerUserId
    );
    expect(foreign).toHaveLength(2);
    expect(foreign.every((c) => c.ownerUserId === "alice")).toBe(true);

    useAppStore.getState().clearPendingChanges(foreign);
    expect(useAppStore.getState().pendingChanges).toEqual([]);
  });

  it("匿名创建的 pending（owner=null）登录后不丢，归属当前账号", () => {
    useAppStore.setState({ token: null, username: null, ownerUserId: null });
    useAppStore.getState().addTask("离线任务", "study");
    expect(useAppStore.getState().pendingChanges[0]?.ownerUserId).toBeNull();

    useAppStore.getState().setAuth("token-a", "alice");
    expect(selectForeignPendingChanges(useAppStore.getState().pendingChanges, "alice")).toEqual([]);
    expect(useAppStore.getState().pendingChanges).toHaveLength(1);
  });
});


describe("S5-6 pendingChanges 归一化（同实体合并 + 上限）", () => {
  it("同一实体连续操作只保留最新一条（不产生 N 条推送）", () => {
    const st = useAppStore.getState();
    st.toggleTopic(7); // done=true
    st.toggleTopic(7); // done=false
    const pending = useAppStore.getState().pendingChanges;
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ entityType: "progress", entityId: "7" });
    expect((pending[0].payload as { done: boolean }).done).toBe(false);
  });

  it("超过 2000 条时丢弃最旧（队列首=最新）", () => {
    const big = Array.from({ length: PENDING_QUEUE_LIMIT + 100 }, (_, i) =>
      change({ entityType: "sessions", entityId: "c-" + i, operation: "CREATE" })
    );
    useAppStore.setState({ pendingChanges: big });
    useAppStore.getState().toggleTopic(9999);
    const pending = useAppStore.getState().pendingChanges;
    expect(pending).toHaveLength(PENDING_QUEUE_LIMIT);
    expect(pending[0].entityType).toBe("progress");
    expect(pending.some((c) => c.entityId === "c-" + (PENDING_QUEUE_LIMIT + 99))).toBe(false);
  });
});

describe("S5-3 habits / habitLogs applier", () => {
  it("upsert 远端习惯与打卡，DELETE 能移除", () => {
    useAppStore.getState().applyRemoteChanges([
      change({
        entityType: "habits",
        entityId: "c-h1",
        payload: {
          id: 11,
          name: "喝水",
          icon: "💧",
          isBoolean: false,
          targetValue: 8,
          unit: "杯",
          schedule: [1, 2, 3],
          color: "#3366ff",
          sortOrder: 2,
        },
      }),
      change({
        entityType: "habitLogs",
        entityId: "c-h1|2026-08-13",
        payload: { habitClientId: "c-h1", logDate: "2026-08-13", value: 2, note: "两杯" },
      }),
    ]);

    let s = useAppStore.getState();
    expect(s.habits).toHaveLength(1);
    expect(s.habits[0]).toMatchObject({
      clientId: "c-h1",
      name: "喝水",
      isBoolean: false,
      targetValue: 8,
      schedule: [1, 2, 3],
      color: "#3366ff",
    });
    expect(s.habitLogs).toHaveLength(1);
    expect(s.habitLogs[0]).toMatchObject({ entityId: "c-h1|2026-08-13", habitClientId: "c-h1", value: 2 });

    // 同实体更新：原位覆盖，不追加
    useAppStore.getState().applyRemoteChanges([
      change({
        entityType: "habits",
        entityId: "c-h1",
        updatedAt: "2026-08-13T11:00:00.000Z",
        payload: { id: 11, name: "多喝水", isBoolean: true, schedule: [0], color: "#ff6600", sortOrder: 1 },
      }),
    ]);
    s = useAppStore.getState();
    expect(s.habits).toHaveLength(1);
    expect(s.habits[0].name).toBe("多喝水");

    // DELETE
    useAppStore.getState().applyRemoteChanges([
      change({ entityType: "habitLogs", entityId: "c-h1|2026-08-13", operation: "DELETE" }),
      change({ entityType: "habits", entityId: "c-h1", operation: "DELETE" }),
    ]);
    s = useAppStore.getState();
    expect(s.habits).toEqual([]);
    expect(s.habitLogs).toEqual([]);
  });

  it("非法习惯打卡 entityId（缺日期）被忽略，不写脏数据", () => {
    useAppStore.getState().applyRemoteChanges([
      change({ entityType: "habitLogs", entityId: "c-h1", payload: { habitClientId: "c-h1", value: 1 } }),
    ]);
    expect(useAppStore.getState().habitLogs).toEqual([]);
  });

  it("重账号清理会同时清空 habits / habitLogs", () => {
    useAppStore.getState().applyRemoteChanges([
      change({ entityType: "habits", entityId: "c-h1", payload: { id: 1, name: "跑步" } }),
      change({ entityType: "habitLogs", entityId: "c-h1|2026-08-13", payload: { habitClientId: "c-h1", logDate: "2026-08-13", value: 1 } }),
    ]);
    useAppStore.getState().resetForLogout();
    expect(useAppStore.getState().habits).toEqual([]);
    expect(useAppStore.getState().habitLogs).toEqual([]);
  });
});

describe("S5-6 持久化拆轻/重两份 key", () => {
  it("写入落到 light/heavy 两个 key；token 永不落 AsyncStorage", async () => {
    useAppStore.getState().setAuth("tok-a", "alice");
    useAppStore.getState().addTask("持久化任务", "study");
    useAppStore.getState().setThemeMode("dark");
    await flushPersistWrites();

    const calls = vi.mocked(AsyncStorage.setItem).mock.calls;
    const keys = calls.map((c) => c[0]);
    expect(keys).toContain(LIGHT_STORAGE_KEY);
    expect(keys).toContain(HEAVY_STORAGE_KEY);

    const lastHeavy = calls.filter((c) => c[0] === HEAVY_STORAGE_KEY).pop();
    const heavy = JSON.parse(lastHeavy?.[1] as string);
    expect(heavy.tasks).toHaveLength(1);
    expect(heavy.pendingChanges).toHaveLength(1);

    const lastLight = calls.filter((c) => c[0] === LIGHT_STORAGE_KEY).pop();
    const light = JSON.parse(lastLight?.[1] as string);
    expect(light.themeMode).toBe("dark");
    expect(light.username).toBe("alice");
    expect(light.token).toBeNull();
    expect(light.tasks).toBeUndefined();
  });
});

describe("每日专注目标（v2.6.12 可人为设置）", () => {
  it("默认 3 小时，设置时归一到 15 分钟并夹在 15–720", () => {
    useAppStore.setState({ dailyFocusGoalMinutes: 180 });
    expect(useAppStore.getState().dailyFocusGoalMinutes).toBe(180);

    useAppStore.getState().setDailyFocusGoalMinutes(240);
    expect(useAppStore.getState().dailyFocusGoalMinutes).toBe(240);

    useAppStore.getState().setDailyFocusGoalMinutes(193);
    expect(useAppStore.getState().dailyFocusGoalMinutes).toBe(195);

    useAppStore.getState().setDailyFocusGoalMinutes(1);
    expect(useAppStore.getState().dailyFocusGoalMinutes).toBe(15);

    useAppStore.getState().setDailyFocusGoalMinutes(9999);
    expect(useAppStore.getState().dailyFocusGoalMinutes).toBe(720);

    useAppStore.getState().setDailyFocusGoalMinutes(Number.NaN);
    expect(useAppStore.getState().dailyFocusGoalMinutes).toBe(180);
  });
});

describe("profile identity lifecycle", () => {
  it("keeps the same account profile on refresh and clears it on account change", () => {
    useAppStore.setState({ token: null, username: null, displayName: null, avatarUrl: null });
    const st = useAppStore.getState();

    st.setAuth("token-a", "alice");
    st.setProfile("阿梨", "/uploads/a/avatar.webp");
    st.setAuth("token-a", "alice");
    expect(useAppStore.getState()).toMatchObject({
      displayName: "阿梨",
      avatarUrl: "/uploads/a/avatar.webp",
    });

    useAppStore.getState().setAuth("token-b", "bob");
    expect(useAppStore.getState()).toMatchObject({ displayName: null, avatarUrl: null });

    useAppStore.getState().setProfile("Bob", "/uploads/b/avatar.webp");
    useAppStore.getState().setAuth(null, null);
    expect(useAppStore.getState()).toMatchObject({ displayName: null, avatarUrl: null });
  });
});
