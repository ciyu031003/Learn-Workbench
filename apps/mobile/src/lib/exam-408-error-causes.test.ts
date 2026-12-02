import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ERROR_CAUSE_LIMIT,
  ERROR_CAUSE_STORAGE_KEY,
  appendErrorCauseRecord,
  dominantErrorCause,
  errorCauseTotal,
  normalizeErrorCauseRecords,
  recordErrorCause,
  summarizeErrorCauses,
  type Exam408ErrorCauseRecord,
} from "./exam-408-error-causes";

const storage = vi.hoisted(() => ({ value: null as string | null }));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async () => storage.value),
    setItem: vi.fn(async (_key: string, value: string) => {
      storage.value = value;
    }),
  },
}));

function record(overrides: Partial<Exam408ErrorCauseRecord> = {}): Exam408ErrorCauseRecord {
  return {
    cardKey: "card-1",
    cause: "memory",
    day: "2026-12-03",
    at: "2026-12-03T01:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  storage.value = null;
});

describe("normalizeErrorCauseRecords", () => {
  it("逐条丢弃脏数据，保留合法记录", () => {
    const parsed = normalizeErrorCauseRecords([
      record(),
      { cardKey: "", cause: "memory", day: "2026-12-03", at: "x" },
      { cardKey: "c2", cause: "unknown", day: "2026-12-03", at: "x" },
      { cardKey: "c3", cause: "calc", day: "12-03", at: "x" },
      { cardKey: "c4", cause: "calc", day: "2026-12-03", at: "" },
      record({ cardKey: "c5", cause: "concept", subjectKey: "os" }),
    ]);
    expect(parsed.map((item) => item.cardKey)).toEqual(["card-1", "c5"]);
    expect(parsed[1].subjectKey).toBe("os");
    expect(normalizeErrorCauseRecords("oops")).toEqual([]);
  });

  it("超过上限截断", () => {
    const many = Array.from({ length: ERROR_CAUSE_LIMIT + 20 }, (_, index) =>
      record({ cardKey: "c" + index, at: "2026-12-03T01:00:00.000Z" }),
    );
    expect(normalizeErrorCauseRecords(many)).toHaveLength(ERROR_CAUSE_LIMIT);
  });
});

describe("appendErrorCauseRecord", () => {
  it("同一张卡同一天只保留最后一次，新记录排最前", () => {
    const first = [record({ cardKey: "a" }), record({ cardKey: "b", cause: "calc" })];
    const next = appendErrorCauseRecord(first, record({ cardKey: "a", cause: "concept" }));
    expect(next).toHaveLength(2);
    expect(next[0]).toMatchObject({ cardKey: "a", cause: "concept" });
    expect(next[1].cardKey).toBe("b");
  });

  it("不同天互不覆盖", () => {
    const next = appendErrorCauseRecord(
      [record({ day: "2026-12-02" })],
      record({ day: "2026-12-03", cause: "read" }),
    );
    expect(next).toHaveLength(2);
  });
});

describe("summarizeErrorCauses / dominantErrorCause", () => {
  it("固定四类顺序，含 0 次，只统计当天", () => {
    const rows = summarizeErrorCauses(
      [
        record({ cardKey: "a", cause: "memory" }),
        record({ cardKey: "b", cause: "memory" }),
        record({ cardKey: "c", cause: "calc" }),
        record({ cardKey: "d", cause: "concept", day: "2026-12-02" }),
      ],
      "2026-12-03",
    );
    expect(rows.map((row) => row.key)).toEqual(["concept", "memory", "calc", "read"]);
    expect(rows.map((row) => row.count)).toEqual([0, 2, 1, 0]);
    expect(errorCauseTotal([record(), record({ cardKey: "b" })], "2026-12-03")).toBe(2);
    expect(dominantErrorCause([record({ cardKey: "a", cause: "read" })], "2026-12-03")?.key).toBe("read");
    expect(dominantErrorCause([], "2026-12-03")).toBeNull();
  });
});

describe("recordErrorCause（本机落盘）", () => {
  it("写入后读回并即时返回最新记录", async () => {
    const next = await recordErrorCause({
      cardKey: " card-9 ",
      cause: "concept",
      day: "2026-12-03",
      subjectKey: "ds",
      now: new Date("2026-12-03T02:00:00.000Z"),
    });
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ cardKey: "card-9", cause: "concept", day: "2026-12-03", subjectKey: "ds" });

    const AsyncStorage = (await import("@react-native-async-storage/async-storage")).default;
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(ERROR_CAUSE_STORAGE_KEY, expect.any(String));
  });

  it("空 cardKey / 非法错因不写库", async () => {
    const AsyncStorage = (await import("@react-native-async-storage/async-storage")).default;
    await recordErrorCause({ cardKey: "  ", cause: "memory", day: "2026-12-03" });
    await recordErrorCause({ cardKey: "c1", cause: "nope" as never, day: "2026-12-03" });
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });
});
