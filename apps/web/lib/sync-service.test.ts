import { describe, it, expect, vi, beforeEach } from "vitest";
import type { PoolClient } from "pg";
import {
  applyChanges,
  collectChangesFromLedger,
  collectChangesSince,
  getLedgerMinSeq,
  ledgerRowToChange,
  recordSyncChanges,
  serverTimeISO,
  upsertSyncDevice,
  SYNC_ENTITY_TYPES,
  type SyncChange,
} from "./sync-service";

const AT = "2026-08-13T10:00:00.000Z";
const EARLIER = "2026-08-13T09:00:00.000Z";
const LATER = "2026-08-13T11:00:00.000Z";

function change(partial: Omit<Partial<SyncChange>, "entityType"> & { entityType: string; entityId: string }): SyncChange {
  return {
    operation: "UPDATE",
    version: 1,
    payload: null,
    updatedAt: AT,
    ...partial,
    entityType: partial.entityType as SyncChange["entityType"],
  };
}

function makeClient(script: (sql: string, params: unknown[]) => { rows: unknown[] }) {
  const query = vi.fn((sql: string, params: unknown[]) => Promise.resolve(script(sql, params)));
  return { client: { query } as unknown as PoolClient, query };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("SYNC_ENTITY_TYPES", () => {
  it("covers every applier and collection branch", () => {
    expect(SYNC_ENTITY_TYPES).toEqual([
      "progress",
      "tasks",
      "sessions",
      "checkins",
      "logs",
      "github",
      "customTopics",
      "exerciseLogs",
      "certificates",
      "habits",
      "habitLogs",
    ]);
  });
});

describe("applyChanges", () => {
  it("skips unknown entity types", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "unknown", entityId: "x" }),
    ]);
    expect(applied).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });

  it("ignores progress with a non-numeric entity id", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "progress", entityId: "abc" }),
    ]);
    expect(applied).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });

  it("rejects checkins with an invalid date entity id", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "checkins", entityId: "2026/08/13" }),
    ]);
    expect(applied).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });

  it("inserts new progress (UPDATE) with coerced payload", async () => {
    const { client, query } = makeClient((sql) =>
      sql.includes("SELECT updated_at, deleted_at FROM topic_progress") ? { rows: [] } : { rows: [] }
    );
    const { applied } = await applyChanges(client, "u-1", [
      change({
        entityType: "progress",
        entityId: "42",
        payload: { done: 1, note: "hello" },
      }),
    ]);
    expect(applied).toBe(1);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO topic_progress"));
    expect(insert).toBeDefined();
    expect(insert![1]).toEqual(["u-1", 42, true, "hello", new Date(AT)]);
  });

  it("does not overwrite newer local progress (LWW)", async () => {
    const { client, query } = makeClient((sql) =>
      sql.includes("SELECT updated_at, deleted_at FROM topic_progress")
        ? { rows: [{ updated_at: new Date(LATER), deleted_at: null }] }
        : { rows: [] }
    );
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "progress", entityId: "42", payload: { done: true, note: null } }),
    ]);
    expect(applied).toBe(1);
    expect(query.mock.calls.some(([sql]) => sql.includes("INSERT INTO topic_progress"))).toBe(false);
  });

  it("does not resurrect progress deleted later (LWW vs deleted_at)", async () => {
    const { client, query } = makeClient((sql) =>
      sql.includes("SELECT updated_at, deleted_at FROM topic_progress")
        ? { rows: [{ updated_at: new Date(EARLIER), deleted_at: new Date(LATER) }] }
        : { rows: [] }
    );
    await applyChanges(client, "u-1", [
      change({ entityType: "progress", entityId: "42", payload: { done: true } }),
    ]);
    expect(query.mock.calls.some(([sql]) => sql.includes("INSERT INTO topic_progress"))).toBe(false);
  });

  it("soft-deletes progress (DELETE)", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "progress", entityId: "7", operation: "DELETE" }),
    ]);
    expect(applied).toBe(1);
    const del = query.mock.calls.find(([sql]) => sql.includes("UPDATE topic_progress SET deleted_at"));
    expect(del).toBeDefined();
    expect(del![1]).toEqual(["u-1", 7, new Date(AT)]);
  });

  it("inserts tasks with defaulted fields and careerKey", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({
        entityType: "tasks",
        entityId: "c-1",
        payload: { title: "T", done: 1, focusMinutes: "25", sortOrder: "3" },
      }),
    ]);
    expect(applied).toBe(1);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO daily_tasks"));
    expect(insert![1]).toEqual([
      "u-1", "c-1", null, "T", null, null, "study", "ict", true, 25, 3, new Date(AT),
    ]);
  });

  it("rejects tasks without a client id", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "tasks", entityId: "" }),
    ]);
    expect(applied).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });

  it("inserts sessions with startedAt fallback", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "sessions", entityId: "c-s1", payload: { durationSeconds: 1500 } }),
    ]);
    expect(applied).toBe(1);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO focus_sessions"));
    expect(insert![1]).toEqual([
      "u-1", "c-s1", null, new Date(AT), null, 1500, null, new Date(AT),
    ]);
  });

  it("inserts logs with string coercion", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    await applyChanges(client, "u-1", [
      change({ entityType: "logs", entityId: "c-l1", payload: { kind: "feynman", title: 123, content: null } }),
    ]);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO log_entries"));
    expect(insert![1]).toEqual([
      "u-1", "c-l1", "feynman", "ict", "123", "", new Date(AT), new Date(AT),
    ]);
  });

  it("inserts github assets pinned to kind='github'", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    await applyChanges(client, "u-1", [
      change({ entityType: "github", entityId: "c-g1", payload: { title: "GH", url: "https://x", content: "c" } }),
    ]);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO resume_assets"));
    expect(insert![1]).toEqual([
      "u-1", "c-g1", "GH", "https://x", "c", new Date(AT),
    ]);
    expect(insert![0]).toContain("'github'");
  });

  it("inserts customTopics with generated topic_key", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    await applyChanges(client, "u-1", [
      change({
        entityType: "customTopics",
        entityId: "c-t1234567890ab",
        payload: { phaseId: "2", title: "CT", summary: null, sortOrder: "1" },
      }),
    ]);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO content_topics"));
    expect(insert![1]).toEqual([
      2, "custom-" + "c-t1234567890ab".slice(0, 12), "CT", null, 1, "u-1", "c-t1234567890ab", new Date(AT),
    ]);
  });

  it("inserts exerciseLogs with coerced payload (type enum + clamp)", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    await applyChanges(client, "u-1", [
      change({
        entityType: "exerciseLogs",
        entityId: "c-sp1",
        payload: { type: "BALL", typeLabel: "篮球", durationSeconds: 1800, source: "MANUAL", startedAt: EARLIER },
      }),
    ]);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO exercise_logs"));
    expect(insert![1]).toEqual([
      "u-1", "c-sp1", "BALL", "篮球", 1800, "MANUAL", null, new Date(EARLIER), new Date(AT),
    ]);
  });

  it("falls back invalid exerciseLogs type to OTHER / source to MANUAL and clamps duration", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    await applyChanges(client, "u-1", [
      change({
        entityType: "exerciseLogs",
        entityId: "c-sp2",
        payload: { type: "NOT_A_TYPE", typeLabel: "  自定义  ", durationSeconds: 999999, source: "HACK" },
      }),
    ]);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO exercise_logs"));
    expect(insert![1]).toEqual([
      "u-1", "c-sp2", "OTHER", "自定义", 86400, "MANUAL", null, new Date(AT), new Date(AT),
    ]);
  });

  it("soft-deletes exerciseLogs by client id", async () => {
    const { client, query } = makeClient(() => ({ rows: [{ id: 9, updated_at: new Date(EARLIER), deleted_at: null }] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "exerciseLogs", entityId: "c-sp3", operation: "DELETE" }),
    ]);
    expect(applied).toBe(1);
    expect(query.mock.calls.find(([sql]) => sql.includes("SET deleted_at"))![1]).toEqual(["u-1", "c-sp3", new Date(AT)]);
  });

  it("inserts certificates with normalized dates", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({
        entityType: "certificates",
        entityId: "c-cert1",
        payload: { name: "CISP", issuer: "中国信息安全测评中心", status: "achieved", earnedDate: "2025-09-30", expiryDate: "2028-09-30", targetDate: "bad-date" },
      }),
    ]);
    expect(applied).toBe(1);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO certificates"));
    expect(insert![1]).toEqual([
      "u-1", "c-cert1", "CISP", "中国信息安全测评中心", "achieved", null, "2025-09-30", "2028-09-30", null, 0, null, new Date(AT),
    ]);
  });

  it("falls back invalid certificate status to planned and rejects empty name", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    await applyChanges(client, "u-1", [
      change({ entityType: "certificates", entityId: "c-cert2", payload: { name: "X", status: "HACK" } }),
    ]);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO certificates"));
    expect(insert![1][4]).toBe("planned");

    const { client: c2, query: q2 } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(c2, "u-1", [
      change({ entityType: "certificates", entityId: "c-cert3", payload: { name: "   " } }),
    ]);
    expect(applied).toBe(0);
    expect(q2.mock.calls.some(([sql]) => sql.includes("INSERT INTO certificates"))).toBe(false);
  });

  it("soft-deletes certificates by client id", async () => {
    const { client, query } = makeClient(() => ({ rows: [{ id: 3, updated_at: new Date(EARLIER), deleted_at: null }] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "certificates", entityId: "c-cert4", operation: "DELETE" }),
    ]);
    expect(applied).toBe(1);
    expect(query.mock.calls.find(([sql]) => sql.includes("UPDATE certificates SET deleted_at"))![1]).toEqual(["u-1", "c-cert4", new Date(AT)]);
  });

  it("inserts habits with client id and normalized schedule", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({
        entityType: "habits",
        entityId: "c-h1",
        payload: { name: "饮水", isBoolean: false, targetValue: 8, unit: "杯", schedule: [1, 1, 3] },
      }),
    ]);
    expect(applied).toBe(1);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO habits"));
    const args = insert![1] as unknown[];
    expect(args[0]).toBe("u-1");
    expect(args[1]).toBe("c-h1");
    expect(args[2]).toBe("饮水");
    expect(args[4]).toBe(false);
    expect(args[5]).toBe(8);
    // 去重并排序
    expect(args[7]).toEqual([1, 3]);
    // 提醒时间段：缺失 → null（不伪造成别的时间）
    expect(args[10]).toBeNull();
    expect(args[11]).toBeNull();
  });

  it("habits 同步会带上并归一化提醒时间段", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({
        entityType: "habits",
        entityId: "c-h3",
        payload: { name: "拉伸", isBoolean: true, remindStart: "07:05", remindEnd: "25:00" },
      }),
    ]);
    expect(applied).toBe(1);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO habits"));
    const args = insert![1] as unknown[];
    // 合法 HH:MM 原样落库；"25:00" 非法 → null
    expect(args[10]).toBe("07:05");
    expect(args[11]).toBeNull();
  });

  it("rejects habits without a name", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "habits", entityId: "c-h2", payload: { name: "   " } }),
    ]);
    expect(applied).toBe(0);
    expect(query.mock.calls.some(([sql]) => sql.includes("INSERT INTO habits"))).toBe(false);
  });

  it("upserts habitLogs by resolving the habit client id", async () => {
    const { client, query } = makeClient((sql) =>
      sql.includes("SELECT id FROM habits")
        ? { rows: [{ id: 42 }] }
        : { rows: [] }
    );
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "habitLogs", entityId: "c-h1|2026-09-14", payload: { value: 3 } }),
    ]);
    expect(applied).toBe(1);
    const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO habit_logs"));
    expect(insert![1]).toEqual(["u-1", 42, "2026-09-14", 3, null, new Date(AT)]);
  });

  it("ignores habitLogs whose habit is unknown", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "habitLogs", entityId: "c-missing|2026-09-14", payload: { value: 1 } }),
    ]);
    expect(applied).toBe(0);
    expect(query.mock.calls.some(([sql]) => sql.includes("INSERT INTO habit_logs"))).toBe(false);
  });

  it("continues after an applier throws and counts the others", async () => {
    let calls = 0;
    const query = vi.fn(() => {
      calls += 1;
      if (calls === 1) return Promise.reject(new Error("boom"));
      return Promise.resolve({ rows: [] });
    });
    const client = { query } as unknown as PoolClient;
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "progress", entityId: "1", payload: { done: true } }),
      change({ entityType: "progress", entityId: "2", payload: { done: true } }),
    ]);
    expect(applied).toBe(1);
    errSpy.mockRestore();
  });

  it("falls back to now() for an invalid updatedAt", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-13T12:00:00.000Z"));
    try {
      const { client, query } = makeClient(() => ({ rows: [] }));
      await applyChanges(client, "u-1", [
        change({ entityType: "progress", entityId: "9", updatedAt: "garbage", payload: { done: true } }),
      ]);
      const insert = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO topic_progress"));
      expect(insert![1]).toEqual(["u-1", 9, true, null, new Date("2026-08-13T12:00:00.000Z")]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("collectChangesSince", () => {
  it("collects changes across all eleven entity types", async () => {
    const script: Record<string, { rows: unknown[] }> = {
      "FROM topic_progress": {
        rows: [
          { id: 1, done: true, note: null, u: new Date(AT), d: null },
          { id: 2, done: false, note: "x", u: new Date(AT), d: new Date(LATER) },
        ],
      },
      "FROM daily_tasks": {
        rows: [
          { id: 5, cid: "c-5", td: "2026-08-13", title: "T", pid: 1, tid: 2, tt: "study", done: true, fm: 25, so: 0, u: new Date(AT), d: null },
          { id: 6, cid: null, td: "2026-08-12", title: "S", pid: null, tid: null, tt: "review", done: false, fm: 0, so: 1, u: new Date(AT), d: null },
        ],
      },
      "FROM focus_sessions": {
        rows: [
          { id: 9, cid: "c-9", tid: 5, st: new Date(AT), et: null, ds: 1500, tag: null, u: new Date(AT), d: null },
        ],
      },
      "FROM checkins": {
        rows: [
          { cd: "2026-08-13", note: "n", u: new Date(AT), d: null },
        ],
      },
      "FROM log_entries": {
        rows: [
          { id: 3, cid: "c-3", kind: "review", title: "L", content: "c", ca: new Date(AT), u: new Date(AT), d: null },
        ],
      },
      "FROM resume_assets": {
        rows: [
          { id: 4, cid: "c-4", title: "GH", url: "u", content: "c", u: new Date(AT), d: new Date(LATER) },
        ],
      },
      "FROM content_topics": {
        rows: [
          { id: 7, cid: "c-7", pid: 1, title: "CT", summary: null, so: 0, u: new Date(AT), d: null },
        ],
      },
      "FROM exercise_logs": {
        rows: [
          { id: 11, cid: "c-11", type: "BALL", tl: "篮球", ds: 1800, source: "MANUAL", note: null, sa: new Date(AT), u: new Date(AT), d: null },
          { id: 12, cid: null, type: "AEROBIC", tl: "跑步", ds: 600, source: "FOCUS", note: null, sa: new Date(AT), u: new Date(AT), d: new Date(LATER) },
        ],
      },
      "FROM certificates": {
        rows: [
          { id: 21, cid: "c-21", name: "CISP", issuer: "测评中心", status: "achieved", td: null, ed: "2025-09-30", xd: "2028-09-30", iu: null, so: 0, note: null, u: new Date(AT), d: null },
          { id: 22, cid: null, name: "HCIP", issuer: null, status: "planned", td: "2026-06-01", ed: null, xd: null, iu: null, so: 0, note: null, u: new Date(AT), d: new Date(LATER) },
        ],
      },
      "FROM habits": {
        rows: [
          { id: 31, cid: "c-31", name: "饮水", icon: "💧", ib: false, tv: "8", unit: "杯", schedule: [0, 1, 2], color: "#0ea5e9", so: 0, u: new Date(AT), d: null },
        ],
      },
      "FROM habit_logs l": {
        rows: [
          { hcid: "c-31", ld: "2026-09-14", value: "8", note: null, u: new Date(AT) },
        ],
      },
    };
    const { client, query } = makeClient((sql) => {
      for (const key of Object.keys(script)) {
        if (sql.includes(key)) return script[key];
      }
      return { rows: [] };
    });

    const changes = await collectChangesSince(client, "u-1", new Date(EARLIER));

    expect(query).toHaveBeenCalledWith(expect.stringContaining("user_id = $1"), ["u-1", new Date(EARLIER)]);

    const byType = (t: string) => changes.filter((c) => c.entityType === t);

    // progress
    expect(byType("progress")).toEqual([
      expect.objectContaining({ entityId: "1", operation: "UPDATE", payload: { done: true, note: null } }),
      expect.objectContaining({ entityId: "2", operation: "DELETE", payload: null }),
    ]);
    // tasks: client id used when present, srv- fallback otherwise
    expect(byType("tasks")).toEqual([
      expect.objectContaining({ entityId: "c-5", payload: expect.objectContaining({ id: 5, clientId: "c-5" }) }),
      expect.objectContaining({ entityId: "srv-6", payload: expect.objectContaining({ id: 6, clientId: null }) }),
    ]);
    // sessions
    expect(byType("sessions")[0]).toEqual(
      expect.objectContaining({
        entityId: "c-9",
        payload: expect.objectContaining({ id: 9, clientId: "c-9", taskId: 5, durationSeconds: 1500 }),
      })
    );
    // checkins use natural key
    expect(byType("checkins")[0]).toEqual(
      expect.objectContaining({ entityId: "2026-08-13", payload: { checkinDate: "2026-08-13", note: "n" } })
    );
    // logs
    expect(byType("logs")[0]).toEqual(
      expect.objectContaining({ entityId: "c-3", payload: expect.objectContaining({ id: 3, clientId: "c-3", kind: "review" }) })
    );
    // github soft-deleted -> DELETE with null payload
    expect(byType("github")[0]).toEqual(
      expect.objectContaining({ entityId: "c-4", operation: "DELETE", payload: null })
    );
    // customTopics
    expect(byType("customTopics")[0]).toEqual(
      expect.objectContaining({ entityId: "c-7", payload: expect.objectContaining({ id: 7, clientId: "c-7", phaseId: 1 }) })
    );
    // exerciseLogs: client id used, soft-deleted -> DELETE
    expect(byType("exerciseLogs")).toEqual([
      expect.objectContaining({
        entityId: "c-11",
        operation: "UPDATE",
        payload: expect.objectContaining({ id: 11, clientId: "c-11", type: "BALL", typeLabel: "篮球", durationSeconds: 1800 }),
      }),
      expect.objectContaining({ entityId: "srv-12", operation: "DELETE", payload: null }),
    ]);
    // certificates: client id used, soft-deleted -> DELETE
    expect(byType("certificates")).toEqual([
      expect.objectContaining({
        entityId: "c-21",
        operation: "UPDATE",
        payload: expect.objectContaining({ id: 21, clientId: "c-21", name: "CISP", status: "achieved", expiryDate: "2028-09-30" }),
      }),
      expect.objectContaining({ entityId: "srv-22", operation: "DELETE", payload: null }),
    ]);
    // habits: client id + normalized schedule
    expect(byType("habits")[0]).toEqual(
      expect.objectContaining({
        entityId: "c-31",
        payload: expect.objectContaining({ name: "饮水", isBoolean: false, targetValue: 8, unit: "杯", schedule: [0, 1, 2] }),
      })
    );
    // habitLogs: 复合键 <habitClientId>|<date>
    expect(byType("habitLogs")[0]).toEqual(
      expect.objectContaining({
        entityId: "c-31|2026-09-14",
        payload: expect.objectContaining({ habitClientId: "c-31", logDate: "2026-09-14", value: 8 }),
      })
    );

    // every change has version 1 and ISO updatedAt
    for (const c of changes) {
      expect(c.version).toBe(1);
      expect(new Date(c.updatedAt).getTime()).not.toBeNaN();
    }
  });
  it("returns an empty list when nothing changed", async () => {
    const { client } = makeClient(() => ({ rows: [] }));
    const changes = await collectChangesSince(client, "u-1", new Date(0));
    expect(changes).toEqual([]);
  });
});

describe("recordSyncChanges", () => {
  it("inserts one row per change with JSON payloads", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const changes = [
      change({ entityType: "progress", entityId: "1", payload: { done: true } }),
      change({ entityType: "tasks", entityId: "c-1", operation: "DELETE" }),
    ];
    await recordSyncChanges(client, "u-1", "dev-1", changes);

    const insertCalls = query.mock.calls.filter(([sql]) => sql.includes("INSERT INTO sync_changes"));
    expect(insertCalls).toHaveLength(2);
    expect(insertCalls[0][1]).toEqual([
      "u-1", "dev-1", "progress", "1", "UPDATE", 1, JSON.stringify({ done: true }), new Date(AT),
    ]);
    expect(insertCalls[1][1]).toEqual([
      "u-1", "dev-1", "tasks", "c-1", "DELETE", 1, null, new Date(AT),
    ]);
  });
});

describe("upsertSyncDevice", () => {
  it("upserts with COALESCE name semantics", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    await upsertSyncDevice(client, "u-1", "dev-1", "手机");
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("ON CONFLICT (user_id, device_id)"),
      ["u-1", "dev-1", "手机"]
    );
  });

  it("passes null when no name is given", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    await upsertSyncDevice(client, "u-1", "dev-1");
    expect(query).toHaveBeenCalledWith(expect.any(String), ["u-1", "dev-1", null]);
  });
});

describe("B5 幂等键 (changeId)", () => {
  it("applyChanges 跳过已应用过的 changeId（客户端重试）", async () => {
    const { client, query } = makeClient((sql) =>
      sql.includes("FROM sync_changes") ? { rows: [{ "?column?": 1 }] } : { rows: [] }
    );
    const { applied } = await applyChanges(client, "u-1", [
      change({ entityType: "tasks", entityId: "c-1", changeId: "chg-1" }),
    ]);
    expect(applied).toBe(0);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("SELECT seq FROM sync_changes WHERE user_id = $1 AND change_id = $2"),
      ["u-1", "chg-1"]
    );
  });

  it("recordSyncChanges 带 change_id 用 ON CONFLICT DO NOTHING（不重复审计）", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    await recordSyncChanges(client, "u-1", "dev-1", [
      change({ entityType: "progress", entityId: "1", changeId: "chg-1" }),
    ]);
    const calls = query.mock.calls.filter(([sql]) => sql.includes("INSERT INTO sync_changes"));
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toContain("ON CONFLICT (user_id, change_id)");
    expect(calls[0][1]).toEqual(["u-1", "dev-1", "progress", "1", "UPDATE", 1, null, new Date(AT), "chg-1"]);
  });

  it("无 change_id 时保持原插入（旧客户端兼容）", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    await recordSyncChanges(client, "u-1", "dev-1", [
      change({ entityType: "checkins", entityId: "2026-08-13" }),
    ]);
    const calls = query.mock.calls.filter(([sql]) => sql.includes("INSERT INTO sync_changes"));
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).not.toContain("ON CONFLICT");
    expect(calls[0][1]).toEqual(["u-1", "dev-1", "checkins", "2026-08-13", "UPDATE", 1, null, new Date(AT)]);
  });
});

/* ============================================================================
   S5-2：逐条回执 / seq 单调序号 / entities 白名单
   ========================================================================== */

describe("S5-2 applyChanges 逐条回执", () => {
  it("未知实体 → rejected(unknown_entity_type)，不调用任何 applier", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    const { applied, receipts } = await applyChanges(client, "u-1", [
      change({ entityType: "futureEntity", entityId: "x", changeId: "c-1" }),
      change({ entityType: "progress", entityId: "abc" }),
    ]);
    expect(applied).toBe(0);
    expect(query.mock.calls.some(([sql]) => sql.includes("SELECT seq FROM sync_changes"))).toBe(false);
    expect(receipts.map((r) => [r.index, r.result, r.reason])).toEqual([
      [0, "rejected", "unknown_entity_type"],
      [1, "rejected", "invalid_entity_id"],
    ]);
    expect(receipts.every((r) => r.seq === null && r.recordIndex === null)).toBe(true);
  });

  it("changeId 重复 → stale(duplicate)，回执带上既有 seq", async () => {
    const { client, query } = makeClient((sql) =>
      sql.includes("SELECT seq FROM sync_changes") ? { rows: [{ seq: "7" }] } : { rows: [] }
    );
    const { applied, receipts } = await applyChanges(client, "u-1", [
      change({ entityType: "progress", entityId: "42", changeId: "chg-dup" }),
    ]);
    expect(applied).toBe(0);
    expect(receipts).toEqual([
      { changeId: "chg-dup", index: 0, result: "stale", reason: "duplicate", seq: 7, recordIndex: null },
    ]);
    // 幂等命中时不再执行 applier（不会写业务表）
    expect(query.mock.calls.some(([sql]) => sql.includes("INSERT INTO topic_progress"))).toBe(false);
  });

  it("回执 index 与请求下标一一对应，applied 带 recordIndex", async () => {
    const { client } = makeClient((sql) =>
      sql.includes("SELECT updated_at, deleted_at FROM topic_progress")
        ? { rows: [{ updated_at: new Date(EARLIER), deleted_at: null }] }
        : { rows: [] }
    );
    const { applied, receipts, okChanges } = await applyChanges(client, "u-1", [
      change({ entityType: "progress", entityId: "1", payload: { done: true, note: null }, changeId: "a" }),
      change({ entityType: "futureEntity", entityId: "x", changeId: "b" }),
      change({ entityType: "progress", entityId: "2", payload: { done: false, note: null }, changeId: "c" }),
    ]);
    expect(applied).toBe(2);
    expect(okChanges).toHaveLength(2);
    expect(receipts).toEqual([
      { changeId: "a", index: 0, result: "applied", reason: "applied", seq: null, recordIndex: 0 },
      { changeId: "b", index: 1, result: "rejected", reason: "unknown_entity_type", seq: null, recordIndex: null },
      { changeId: "c", index: 2, result: "applied", reason: "applied", seq: null, recordIndex: 1 },
    ]);
  });

  it("applier 抛错 → rejected(apply_failed)，不中断同批其它条", async () => {
    let calls = 0;
    const { client } = makeClient((sql) => {
      if (sql.includes("FROM topic_progress")) {
        calls += 1;
        if (calls === 1) throw new Error("boom");
      }
      return { rows: [] };
    });
    const { receipts } = await applyChanges(client, "u-1", [
      change({ entityType: "progress", entityId: "1", payload: { done: true, note: null } }),
      change({ entityType: "checkins", entityId: "2026-08-13", payload: { checkinDate: "2026-08-13", note: null } }),
    ]);
    expect(receipts[0]).toMatchObject({ result: "rejected", reason: "apply_failed" });
    expect(receipts[1]).toMatchObject({ result: "applied" });
  });
});

describe("S5-2 seq 单调序号（recordSyncChanges RETURNING seq）", () => {
  it("按入参顺序返回 seq（同 updatedAt 平局时后者 seq 更大）", async () => {
    let seq = 40;
    const { client } = makeClient((sql) =>
      sql.includes("INSERT INTO sync_changes") ? { rows: [{ seq: String(++seq) }] } : { rows: [] }
    );
    const seqs = await recordSyncChanges(client, "u-1", "dev-1", [
      change({ entityType: "progress", entityId: "1", payload: { done: true, note: null }, changeId: "a" }),
      change({ entityType: "progress", entityId: "1", payload: { done: false, note: null }, changeId: "b" }),
    ]);
    expect(seqs).toEqual([41, 42]);
    expect(seqs[0]!).toBeLessThan(seqs[1]!);
  });

  it("并发重复（ON CONFLICT 无返回行）→ 回读既有 seq", async () => {
    const { client } = makeClient((sql) => {
      if (sql.includes("INSERT INTO sync_changes")) return { rows: [] }; // 冲突：DO NOTHING
      if (sql.includes("SELECT seq FROM sync_changes")) return { rows: [{ seq: "12" }] };
      return { rows: [] };
    });
    const seqs = await recordSyncChanges(client, "u-1", "dev-1", [
      change({ entityType: "progress", entityId: "1", payload: { done: true, note: null }, changeId: "dup" }),
    ]);
    expect(seqs).toEqual([12]);
  });

  it("数据库未返回 seq 时保留 null（不伪造序号）", async () => {
    const { client } = makeClient(() => ({ rows: [] }));
    const seqs = await recordSyncChanges(client, "u-1", "dev-1", [
      change({ entityType: "checkins", entityId: "2026-08-13" }),
    ]);
    expect(seqs).toEqual([null]);
  });
});

describe("S5-2 collectChangesSince entities 白名单与稳定排序", () => {
  const progressRow = { id: 1, done: true, note: null, u: new Date(AT), d: null };
  const taskRow = {
    id: 5, cid: "c-5", td: "2026-08-13", title: "任务", pid: null, tid: null,
    tt: "study", ck: "ict", done: false, fm: 0, so: 0, u: new Date(AT), d: null,
  };
  const script = (sql: string) => {
    if (sql.includes("FROM topic_progress")) return { rows: [progressRow] };
    if (sql.includes("FROM daily_tasks")) return { rows: [taskRow] };
    return { rows: [] };
  };

  it("只返回白名单内的实体", async () => {
    const { client } = makeClient(script);
    const changes = await collectChangesSince(client, "u-1", new Date(EARLIER), { entities: ["tasks"] });
    expect(changes.map((c) => c.entityType)).toEqual(["tasks"]);
    expect(changes[0].entityId).toBe("c-5");
  });

  it("不传白名单时保持 v1 行为（全部实体）", async () => {
    const { client } = makeClient(script);
    const changes = await collectChangesSince(client, "u-1", new Date(EARLIER));
    expect(new Set(changes.map((c) => c.entityType))).toEqual(new Set(["progress", "tasks"]));
  });

  it("按 updatedAt → entityType → entityId 稳定排序（游标分页可复现）", async () => {
    const { client } = makeClient((sql) => {
      if (sql.includes("FROM topic_progress")) {
        return {
          rows: [
            { id: 2, done: true, note: null, u: new Date(AT), d: null },
            { id: 1, done: false, note: null, u: new Date(EARLIER), d: null },
          ],
        };
      }
      return { rows: [] };
    });
    const changes = await collectChangesSince(client, "u-1", new Date(0));
    expect(changes.map((c) => [c.entityId, c.updatedAt])).toEqual([
      ["1", EARLIER],
      ["2", AT],
    ]);
  });
});

describe("S5-2 serverTimeISO", () => {
  it("固定按 Asia/Shanghai（+08:00）输出 ISO-8601", () => {
    expect(serverTimeISO(new Date("2026-08-13T10:00:00.000Z"))).toBe("2026-08-13T18:00:00.000+08:00");
    expect(serverTimeISO("2026-08-13T10:00:00.000Z")).toBe("2026-08-13T18:00:00.000+08:00");
  });
});

/* ============================ v2.1 ledger 单源 pull ============================ */

describe("ledgerRowToChange", () => {
  const row = (over: Partial<Parameters<typeof ledgerRowToChange>[0]>) => ({
    seq: 7,
    entity_type: "tasks",
    entity_id: "srv-11",
    operation: "UPDATE",
    version: 1,
    payload: {},
    created_at: new Date(AT),
    ...over,
  });

  it("软删除（payload.deleted_at 非空）与物理 DELETE 都转 DELETE + payload=null", () => {
    const soft = ledgerRowToChange(
      row({ operation: "UPDATE", payload: { title: "t", deleted_at: AT } }) as never
    );
    expect(soft?.operation).toBe("DELETE");
    expect(soft?.payload).toBeNull();

    const hard = ledgerRowToChange(row({ operation: "DELETE", payload: { title: "t" } }) as never);
    expect(hard?.operation).toBe("DELETE");
    expect(hard?.payload).toBeNull();
  });

  it("触发器行（snake_case）按 collect 口径映射 tasks/progress/checkins", () => {
    const tasks = ledgerRowToChange(
      row({
        entity_type: "tasks",
        entity_id: "srv-11",
        payload: {
          id: 11, client_id: null, task_date: "2026-08-13", title: "写周报", phase_id: 3,
          topic_id: null, task_type: "deep", career_key: "backend", done: true,
          focus_minutes: 25, sort_order: 2,
        },
      }) as never
    );
    // collect 的 SELECT 别名即此形状：bigint id → string，snake → camel
    expect(tasks?.payload).toEqual({
      id: "11", clientId: null, taskDate: "2026-08-13", title: "写周报", phaseId: 3,
      topicId: null, taskType: "deep", careerKey: "backend", done: true,
      focusMinutes: 25, sortOrder: 2,
    });

    const progress = ledgerRowToChange(
      row({ entity_type: "progress", entity_id: "42", payload: { done: true, note: "ok" } }) as never
    );
    expect(progress?.payload).toEqual({ done: true, note: "ok" });

    const checkin = ledgerRowToChange(
      row({ entity_type: "checkins", entity_id: "2026-08-13", payload: { checkin_date: "2026-08-13", note: null } }) as never
    );
    expect(checkin?.payload).toEqual({ checkinDate: "2026-08-13", note: null });
  });

  it("habits：target_value 数值化、schedule 非数组回退全周；habitLogs 从 entity_id 取 habitClientId", () => {
    const habits = ledgerRowToChange(
      row({
        entity_type: "habits",
        entity_id: "srv-9",
        payload: { id: 9, client_id: "c-9", name: "喝水", icon: null, is_boolean: true, target_value: null, unit: null, schedule: null, color: "#fff", sort_order: 1 },
      }) as never
    );
    expect(habits?.payload).toMatchObject({ id: "9", clientId: "c-9", targetValue: null, schedule: [0, 1, 2, 3, 4, 5, 6] });

    const log = ledgerRowToChange(
      row({
        entity_type: "habitLogs",
        entity_id: "c-9|2026-08-13",
        payload: { habit_id: 9, log_date: "2026-08-13T00:00:00", value: "2.5", note: null },
      }) as never
    );
    expect(log?.payload).toEqual({ habitClientId: "c-9", logDate: "2026-08-13", value: 2.5, note: null });
  });

  it("push 行（payload 已是 camelCase 契约形状）原样透传", () => {
    const pushed = ledgerRowToChange(
      row({
        entity_type: "sessions",
        entity_id: "srv-5",
        payload: { id: "5", clientId: "c-5", taskId: "srv-1", startedAt: AT, endedAt: AT, durationSeconds: 90, tag: "focus" },
      }) as never
    );
    expect(pushed?.payload).toEqual({
      id: "5", clientId: "c-5", taskId: "srv-1", startedAt: AT, endedAt: AT, durationSeconds: 90, tag: "focus",
    });
  });

  it("白名单外实体返回 null", () => {
    expect(ledgerRowToChange(row({ entity_type: "notAThing" }) as never)).toBeNull();
  });
});

describe("collectChangesFromLedger", () => {
  it("按 seq 顺序回放并多取 1 行判断 hasMore，lastSeq 取本页末行", async () => {
    const { client, query } = makeClient((sql) => {
      if (sql.includes("FROM sync_changes")) {
        return {
          rows: [
            { seq: "10", entity_type: "tasks", entity_id: "srv-1", operation: "UPDATE", version: "1", payload: { title: "a" }, created_at: new Date(EARLIER) },
            { seq: "11", entity_type: "tasks", entity_id: "srv-2", operation: "CREATE", version: "1", payload: { title: "b" }, created_at: new Date(AT) },
            { seq: "12", entity_type: "tasks", entity_id: "srv-3", operation: "UPDATE", version: "1", payload: { title: "c" }, created_at: new Date(LATER) },
          ],
        };
      }
      return { rows: [] };
    });
    const result = await collectChangesFromLedger(client, "u-1", 9, 2);
    expect(result.hasMore).toBe(true);
    expect(result.lastSeq).toBe(11);
    expect(result.changes).toHaveLength(2);
    expect(result.changes.map((c) => c.entityId)).toEqual(["srv-1", "srv-2"]);
    // SQL 带占位符参数：afterSeq=9、limit=3（page+1）
    const call = query.mock.calls.find((c) => String(c[0]).includes("FROM sync_changes"));
    expect(call?.[1]).toEqual(["u-1", 9, 3]);
  });

  it("空页：hasMore=false 且 lastSeq 回落为传入起点", async () => {
    const { client } = makeClient(() => ({ rows: [] }));
    const result = await collectChangesFromLedger(client, "u-1", 41, 500);
    expect(result).toEqual({ changes: [], hasMore: false, lastSeq: 41 });
  });

  it("entities 白名单走 entity_type = ANY 分支", async () => {
    const { client, query } = makeClient(() => ({ rows: [] }));
    await collectChangesFromLedger(client, "u-1", 0, 500, { entities: ["tasks", "logs"] });
    const call = query.mock.calls.find((c) => String(c[0]).includes("ANY"));
    expect(call?.[1]).toEqual(["u-1", 0, ["tasks", "logs"], 501]);
  });
});

describe("getLedgerMinSeq", () => {
  it("无行返回 0；有行返回 MIN(seq)", async () => {
    const empty = makeClient(() => ({ rows: [{ min_seq: null }] }));
    expect(await getLedgerMinSeq(empty.client, "u-1")).toBe(0);

    const some = makeClient(() => ({ rows: [{ min_seq: "120" }] }));
    expect(await getLedgerMinSeq(some.client, "u-1")).toBe(120);
  });
});
