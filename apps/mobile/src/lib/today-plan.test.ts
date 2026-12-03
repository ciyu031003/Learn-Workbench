import { describe, it, expect } from "vitest";
import { habitCompletionValue, habitTaskTitle, linkedHabitNameOf, nextHabitToggle, orderTodayTasks } from "./today-plan";

/**
 * 今日页计划/习惯联动（2026-12）：
 *  - 「[习惯] 名称」解析必须是唯一口径；
 *  - 三件事排序必须未完成在前且稳定，避免完成任务占满前三条。
 */
describe("habitTaskTitle / linkedHabitNameOf", () => {
  it("生成联动任务标题并去掉首尾空格", () => {
    expect(habitTaskTitle("  阅读 30 分钟 ")).toBe("[习惯] 阅读 30 分钟");
  });

  it("解析联动任务标题", () => {
    expect(linkedHabitNameOf("[习惯] 阅读")).toBe("阅读");
    expect(linkedHabitNameOf("[习惯]   冥想  ")).toBe("冥想");
  });

  it("普通任务 / 空名 / 非字符串都返回 null", () => {
    expect(linkedHabitNameOf("复习 408")).toBeNull();
    expect(linkedHabitNameOf("[习惯]    ")).toBeNull();
    expect(linkedHabitNameOf(null)).toBeNull();
    expect(linkedHabitNameOf(undefined)).toBeNull();
  });

  it("生成与解析互为逆运算", () => {
    const name = "拉伸 10 分钟";
    expect(linkedHabitNameOf(habitTaskTitle(name))).toBe(name);
  });
});

describe("orderTodayTasks", () => {
  const tasks = [
    { id: 1, done: true },
    { id: 2, done: false },
    { id: 3, done: true },
    { id: 4, done: false },
  ];

  it("未完成在前，已完成在后", () => {
    expect(orderTodayTasks(tasks).map((t) => t.id)).toEqual([2, 4, 1, 3]);
  });

  it("同状态保持原顺序（稳定）", () => {
    const pending = orderTodayTasks(tasks).filter((t) => !t.done);
    expect(pending.map((t) => t.id)).toEqual([2, 4]);
  });

  it("不修改入参数组", () => {
    const copy = [...tasks];
    orderTodayTasks(tasks);
    expect(tasks).toEqual(copy);
  });
});


describe("nextHabitToggle", () => {
  it("布尔习惯未完成 → 写入 1，完成 → 清零", () => {
    expect(
      nextHabitToggle({ isBoolean: true, targetValue: null, value: 0, done: false })
    ).toEqual({ action: "log", value: 1, done: true });
    expect(
      nextHabitToggle({ isBoolean: true, targetValue: null, value: 1, done: true })
    ).toEqual({ action: "clear", value: 0, done: false });
  });

  it("量化习惯每次 +1，达到目标才算完成", () => {
    expect(
      nextHabitToggle({ isBoolean: false, targetValue: 8, value: 2, done: false })
    ).toEqual({ action: "log", value: 3, done: false });
    expect(
      nextHabitToggle({ isBoolean: false, targetValue: 8, value: 7, done: false })
    ).toEqual({ action: "log", value: 8, done: true });
  });

  it("达到目标后再次点按会清零", () => {
    expect(
      nextHabitToggle({ isBoolean: false, targetValue: 8, value: 8, done: true })
    ).toEqual({ action: "clear", value: 0, done: false });
  });

  it("量化习惯没填目标时按一次完成处理", () => {
    expect(
      nextHabitToggle({ isBoolean: false, targetValue: null, value: 0, done: false })
    ).toEqual({ action: "log", value: 1, done: true });
  });

  it("任务联动完成时直接写到目标值", () => {
    expect(habitCompletionValue({ isBoolean: true, targetValue: null })).toBe(1);
    expect(habitCompletionValue({ isBoolean: false, targetValue: 8 })).toBe(8);
    expect(habitCompletionValue({ isBoolean: false, targetValue: null })).toBe(1);
  });
});
