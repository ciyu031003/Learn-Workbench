import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db", () => ({ pgPool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock("@/lib/session", () => ({ currentUserId: vi.fn() }));
import { pgPool } from "@/lib/db";
import { currentUserId } from "@/lib/session";
import { GET, POST, PATCH } from "./route";

const queryMock = vi.mocked(pgPool.query);
const currentUserIdMock = vi.mocked(currentUserId);

beforeEach(() => {
  vi.clearAllMocks();
  currentUserIdMock.mockResolvedValue("u-1");
});

describe("GET /api/tasks", () => {
  it("queries tasks for the given date (defaults to today)", async () => {
    queryMock.mockResolvedValue({ rows: [{ id: 1, title: "T" }] } as never);
    const res = await GET(new Request("http://localhost/api/tasks?date=2026-08-13"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ tasks: [{ id: 1, title: "T" }] });
    expect(queryMock).toHaveBeenCalledWith(expect.any(String), ["u-1", "2026-08-13", "ict"]);
    // 客户端 DailyTask 用 camelCase：SQL 必须显式别名，否则 focusMinutes/taskType 全是 undefined
    const sql = String(queryMock.mock.calls[1][0]);
    expect(sql).toContain('focus_minutes AS "focusMinutes"');
    expect(sql).toContain('task_type AS "taskType"');
  });

  it("filters by an explicit career param", async () => {
    queryMock.mockResolvedValue({ rows: [] } as never);
    const res = await GET(new Request("http://localhost/api/tasks?date=2026-08-13&career=english"));
    expect(res.status).toBe(200);
    expect(queryMock).toHaveBeenCalledWith(expect.any(String), ["u-1", "2026-08-13", "english"]);
  });
});

describe("POST /api/tasks", () => {
  it("returns 400 when the title is empty", async () => {
    const res = await POST(
      new Request("http://localhost/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "  " }),
      })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "标题不能为空" });
  });

  it("creates a task with normalized phaseId", async () => {
    queryMock.mockResolvedValue({ rows: [{ id: 9, title: "学" }] } as never);
    const res = await POST(
      new Request("http://localhost/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskDate: "2026-08-14", title: "学", taskType: "study", phaseId: "", clientId: "c-1" }),
      })
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ task: { id: 9, title: "学" } });
    expect(queryMock).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO daily_tasks"), [
      "u-1",
      "c-1",
      "2026-08-14",
      "学",
      "study",
      null,
      "ict",
    ]);
  });

  it("generates a stable clientId when the caller omits one", async () => {
    queryMock.mockResolvedValue({ rows: [{ id: 10, title: "学" }] } as never);
    const res = await POST(
      new Request("http://localhost/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "学" }),
      })
    );
    expect(res.status).toBe(201);
    const params = queryMock.mock.calls[0][1] as unknown[];
    expect(typeof params[1]).toBe("string");
    expect(String(params[1]).length).toBeGreaterThan(8);
  });
});

describe("PATCH /api/tasks", () => {
  it("returns 400 for an invalid id", async () => {
    const res = await PATCH(
      new Request("http://localhost/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "x", done: true }),
      })
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 when there is nothing to update", async () => {
    const res = await PATCH(
      new Request("http://localhost/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: 1 }),
      })
    );
    expect(res.status).toBe(400);
  });

  it("builds a dynamic UPDATE for boolean fields", async () => {
    queryMock.mockResolvedValue({ rows: [{ id: 1, done: true }] } as never);
    const res = await PATCH(
      new Request("http://localhost/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: 1, done: true }),
      })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ task: { id: 1, done: true } });
    expect(queryMock).toHaveBeenCalledWith(
      expect.stringContaining('done = $1'),
      [true, 1, "u-1"]
    );
  });
});
