import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  LOOP_PROGRESS_STORAGE_KEY,
  autoLoopDone,
  emptyLoopProgress,
  loadLoopProgress,
  loopDoneCount,
  mergeLoopDone,
  nextLoopStep,
  normalizeLoopProgress,
  saveLoopProgress,
  toggleLoopStep,
} from "./exam-408-loop-progress";

const storage = vi.hoisted(() => ({ value: null as string | null }));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async () => storage.value),
    setItem: vi.fn(async (_key: string, value: string) => {
      storage.value = value;
    }),
  },
}));

beforeEach(() => {
  storage.value = null;
});

describe("normalizeLoopProgress（脏数据收敛）", () => {
  it("合法结构只保留四个已知步骤的 true", () => {
    const parsed = normalizeLoopProgress({
      date: "2026-12-03",
      done: { preview: true, practice: false, review: "yes", recall: true, extra: true },
      updatedAt: "2026-12-03T01:00:00.000Z",
    });
    expect(parsed).toEqual({
      date: "2026-12-03",
      done: { preview: true, recall: true },
      updatedAt: "2026-12-03T01:00:00.000Z",
    });
  });

  it("缺日期 / 日期格式错 / 非对象一律 null", () => {
    expect(normalizeLoopProgress(null)).toBeNull();
    expect(normalizeLoopProgress("x")).toBeNull();
    expect(normalizeLoopProgress({ date: "12-03", done: {} })).toBeNull();
    expect(normalizeLoopProgress({ done: { preview: true } })).toBeNull();
  });

  it("缺 updatedAt 用纪元时间兜底（不抛异常）", () => {
    expect(normalizeLoopProgress({ date: "2026-12-03", done: {} })?.updatedAt).toBe("1970-01-01T00:00:00.000Z");
  });
});

describe("toggleLoopStep / 计数", () => {
  it("同一入口点两次回到未完成，且不改原对象", () => {
    const base = emptyLoopProgress("2026-12-03", "2026-12-03T00:00:00.000Z");
    const on = toggleLoopStep(base, "preview", "2026-12-03T01:00:00.000Z");
    expect(on.done.preview).toBe(true);
    expect(base.done.preview).toBeUndefined();
    const off = toggleLoopStep(on, "preview", "2026-12-03T02:00:00.000Z");
    expect(off.done.preview).toBeUndefined();
    expect(off.updatedAt).toBe("2026-12-03T02:00:00.000Z");
  });

  it("完成数 / 下一步：按 预习→基础练→复盘→复习 顺序", () => {
    const done = { preview: true, practice: false, review: true, recall: false };
    expect(loopDoneCount(done)).toBe(2);
    expect(nextLoopStep(done)).toBe("practice");
    expect(nextLoopStep({ preview: true, practice: true, review: true, recall: true })).toBeNull();
  });
});

describe("autoLoopDone（只用真实数据判定）", () => {
  it("刷满 10 张自动完成基础练；到期清零且今天有记录才自动完成复习", () => {
    expect(autoLoopDone({ today: { done: 10 }, totals: { dueCount: 3 } }, 10)).toEqual({ practice: true });
    expect(autoLoopDone({ today: { done: 4 }, totals: { dueCount: 0 } }, 10)).toEqual({ recall: true });
    expect(autoLoopDone({ today: { done: 0 }, totals: { dueCount: 0 } }, 10)).toEqual({});
  });

  it("board 为空 / 脏数据不产生自动完成", () => {
    expect(autoLoopDone(null, 10)).toEqual({});
    expect(autoLoopDone({ today: { done: Number.NaN }, totals: { dueCount: -5 } }, 10)).toEqual({});
  });

  it("手动勾选与自动判定取并集", () => {
    const progress = toggleLoopStep(emptyLoopProgress("2026-12-03"), "preview");
    const merged = mergeLoopDone(progress, { practice: true });
    expect(merged).toEqual({ preview: true, practice: true, review: false, recall: false });
  });
});

describe("本机读写", () => {
  it("跨天自动重置，不把昨天的勾带到今天", async () => {
    await saveLoopProgress({ date: "2026-12-02", done: { preview: true }, updatedAt: "2026-12-02T01:00:00.000Z" });
    const today = await loadLoopProgress("2026-12-03");
    expect(today).toEqual({ date: "2026-12-03", done: {}, updatedAt: today.updatedAt });
    expect(today.done.preview).toBeUndefined();
  });

  it("同一天读回自己的勾；坏 JSON 回落空进度", async () => {
    storage.value = JSON.stringify({ date: "2026-12-03", done: { review: true }, updatedAt: "2026-12-03T03:00:00.000Z" });
    const same = await loadLoopProgress("2026-12-03");
    expect(same.done.review).toBe(true);

    storage.value = "{not-json";
    const fallback = await loadLoopProgress("2026-12-03");
    expect(fallback.done).toEqual({});
  });

  it("使用约定的本机键", async () => {
    const AsyncStorage = (await import("@react-native-async-storage/async-storage")).default;
    await saveLoopProgress(emptyLoopProgress("2026-12-03"));
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(LOOP_PROGRESS_STORAGE_KEY, expect.any(String));
  });
});
