import { describe, expect, it } from "vitest";
import { groupHabitsByPeriod, habitPeriodOf } from "./habit-groups";

describe("habitPeriodOf", () => {
  it("按一天中的时间分段", () => {
    expect(habitPeriodOf("07:00")).toBe("morning");
    expect(habitPeriodOf("13:30")).toBe("day");
    expect(habitPeriodOf("20:00")).toBe("evening");
    expect(habitPeriodOf("01:00")).toBe("evening");
  });

  it("没有时间 / 非法时间进入未设时间", () => {
    expect(habitPeriodOf(null)).toBe("any");
    expect(habitPeriodOf("25:99")).toBe("any");
    expect(habitPeriodOf("")).toBe("any");
  });
});

describe("groupHabitsByPeriod", () => {
  it("按早晨、白天、晚上、未设时间排序，组内按时间升序", () => {
    const habits = [
      { id: 1, remindStart: "20:00", sortOrder: 0 },
      { id: 2, remindStart: "07:30", sortOrder: 2 },
      { id: 3, remindStart: null, sortOrder: 1 },
      { id: 4, remindStart: "07:00", sortOrder: 1 },
      { id: 5, remindStart: "13:00", sortOrder: 0 },
    ];
    const groups = groupHabitsByPeriod(habits);
    expect(groups.map((g) => g.key)).toEqual(["morning", "day", "evening", "any"]);
    expect(groups.map((g) => g.range)).toEqual(["05:00–12:00", "12:00–18:00", "18:00–次日 05:00", ""]);
    expect(groups[0].items.map((h) => h.id)).toEqual([4, 2]);
    expect(groups[3].items.map((h) => h.id)).toEqual([3]);
  });

  it("空列表不产生空分组", () => {
    expect(groupHabitsByPeriod([])).toEqual([]);
  });
});
