import { describe, expect, it } from "vitest";
import { mergeLocalOnlyHabits } from "./habit-local-merge";

const base = {
  isBoolean: true,
  targetValue: null as number | null,
  unit: null as string | null,
  schedule: [0, 1, 2, 3, 4, 5, 6],
  color: "#6366f1",
  sortOrder: 0,
  remindStart: null as string | null,
  remindEnd: null as string | null,
};

describe("mergeLocalOnlyHabits", () => {
  it("云端为空时保留本地新建习惯与打卡", () => {
    const merged = mergeLocalOnlyHabits(
      [],
      [],
      [{ ...base, id: -1, clientId: "c-local", name: "饮水", icon: "💧" }],
      [{ entityId: "c-local|2026-12-04", habitClientId: "c-local", logDate: "2026-12-04", value: 3, note: null, updatedAt: "2026-12-04T00:00:00.000Z" }]
    );
    expect(merged.habits).toHaveLength(1);
    expect(merged.habits[0]).toMatchObject({ id: -1, name: "饮水" });
    expect(merged.logs).toEqual([{ habitId: -1, logDate: "2026-12-04", value: 3, note: null }]);
  });

  it("云端正向 id 的旧数据不会重复追加；已同步的同 clientId 以云端为准", () => {
    const merged = mergeLocalOnlyHabits(
      [{ ...base, id: 7, clientId: "c-synced", name: "云端名", icon: null }],
      [],
      [
        { ...base, id: 7, clientId: "c-synced", name: "本地旧名", icon: null },
        { ...base, id: -2, clientId: "c-new", name: "本地新", icon: null },
      ],
      []
    );
    expect(merged.habits.map((h) => h.name)).toEqual(["云端名", "本地新"]);
  });

  it("没有本地新建时原样返回云端列表", () => {
    const api = [{ ...base, id: 9, clientId: "c-9", name: "跑步", icon: null }];
    const merged = mergeLocalOnlyHabits(api, [], [], []);
    expect(merged.habits).toEqual(api);
    expect(merged.logs).toEqual([]);
  });
});
