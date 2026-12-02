import { describe, it, expect } from "vitest";
import {
  buildGrowthInsights,
  buildGrowthMetricCards,
  type GrowthInsightInput,
  type GrowthMetricCard,
} from "./growth-insights-model";

/**
 * 数据看板纯派生层（2026-12 重构）：
 *  - 没记录 ≠ 0（ratio = null，主值「—」）；
 *  - 建议必须按「补短板 → 保优势 → 续节奏」排序，最多 3 条；
 *  - 每条建议都带可执行入口（route + actionLabel）。
 */
describe("buildGrowthMetricCards", () => {
  const base = {
    habitsDone: 2,
    habitsScheduled: 4,
    waterMl: 1200,
    waterTargetMl: 2000,
    waterRecorded: true,
    exerciseMinutes: 20,
    exerciseTargetMinutes: 30,
    dietKcal: 1200,
    dietTargetKcal: 2000,
  };

  it("四张卡顺序固定且带入口", () => {
    const cards = buildGrowthMetricCards(base);
    expect(cards.map((c) => c.key)).toEqual(["habits", "water", "exercise", "diet"]);
    expect(cards.map((c) => c.route)).toEqual(["/habits", "/nutrition", "/workout-add", "/nutrition-add"]);
    expect(cards.every((c) => c.actionLabel.length > 0)).toBe(true);
  });

  it("主值按口径格式化（升 / 分钟 / 千卡）", () => {
    const cards = buildGrowthMetricCards(base);
    expect(cards[0].valueLabel).toBe("2 / 4");
    expect(cards[1].valueLabel).toBe("1.2 / 2.0");
    expect(cards[1].unit).toBe("L");
    expect(cards[2].valueLabel).toBe("20 / 30");
    expect(cards[3].valueLabel).toBe("1200 / 2000");
    expect(cards[1].ratio).toBeCloseTo(0.6);
  });

  it("饮水没记录时 ratio = null（不把没喝水当成 0%）", () => {
    const cards = buildGrowthMetricCards({ ...base, waterMl: 0, waterRecorded: false });
    expect(cards[1].ratio).toBeNull();
    expect(cards[1].valueLabel).toBe("0.0 / 2.0");
  });

  it("daily 未回来时运动显示「—」，不伪造 0 分钟", () => {
    const cards = buildGrowthMetricCards({ ...base, exerciseMinutes: null, dietKcal: null });
    expect(cards[2].ratio).toBeNull();
    expect(cards[2].valueLabel).toBe("—");
    expect(cards[3].ratio).toBeNull();
    expect(cards[3].valueLabel).toBe("—");
  });

  it("目标非正时 ratio = null（避免除零画出假进度）", () => {
    const cards = buildGrowthMetricCards({ ...base, waterTargetMl: 0, dietTargetKcal: 0 });
    expect(cards[1].ratio).toBeNull();
    expect(cards[3].ratio).toBeNull();
  });
});

function metric(overrides: Partial<GrowthMetricCard> & Pick<GrowthMetricCard, "key" | "label" | "ratio">): GrowthMetricCard {
  return {
    valueLabel: "—",
    unit: "项",
    actionLabel: "去处理",
    route: "/nutrition",
    ...overrides,
  };
}

const metrics: GrowthMetricCard[] = [
  metric({ key: "habits", label: "习惯", ratio: 1, valueLabel: "4 / 4" }),
  metric({ key: "water", label: "饮水", ratio: 0.4, valueLabel: "0.8 / 2.0", unit: "L" }),
  metric({ key: "exercise", label: "运动", ratio: 0.2, valueLabel: "6 / 30", unit: "min", route: "/workout-add", actionLabel: "记训练" }),
  metric({ key: "diet", label: "饮食", ratio: 0.9, valueLabel: "1800 / 2000", unit: "kcal" }),
];

function input(overrides: Partial<GrowthInsightInput> = {}): GrowthInsightInput {
  return { metrics, recordedDays: 3, streakDays: 1, ...overrides };
}

describe("buildGrowthInsights", () => {
  it("全无数据时给一条冷启动建议", () => {
    const list = buildGrowthInsights({
      metrics: metrics.map((m) => ({ ...m, ratio: null })),
      recordedDays: 0,
      streakDays: 0,
    });
    expect(list).toHaveLength(1);
    expect(list[0].key).toBe("start");
    expect(list[0].route).toBe("/nutrition");
  });

  it("第一条永远是「最值得补」，且取完成度最低的一项", () => {
    const list = buildGrowthInsights(input());
    expect(list[0].key).toBe("focus-exercise");
    expect(list[0].title).toContain("运动");
    expect(list[0].body).toContain("20%");
    expect(list[0].route).toBe("/workout-add");
  });

  it("优势项：达标时提示「已经达标」，不再给补短板建议", () => {
    const list = buildGrowthInsights(
      input({
        metrics: [
          metric({ key: "habits", label: "习惯", ratio: 1 }),
          metric({ key: "water", label: "饮水", ratio: 0.95 }),
          metric({ key: "exercise", label: "运动", ratio: 0.85 }),
          metric({ key: "diet", label: "饮食", ratio: 0.9 }),
        ],
      })
    );
    expect(list.some((item) => item.key.startsWith("focus-"))).toBe(false);
    expect(list[0].key).toBe("strength-habits");
    expect(list[0].title).toContain("达标");
  });

  it("节奏：全勤 / 只差一天 / 过半 / 偏慢 四种口径", () => {
    const all = buildGrowthInsights(input({ recordedDays: 7 }));
    expect(all.at(-1)?.key).toBe("rhythm-full");

    const almost = buildGrowthInsights(input({ recordedDays: 6 }));
    expect(almost.at(-1)?.key).toBe("rhythm-almost");
    expect(almost.at(-1)?.actionLabel).toBe("去记录");

    const half = buildGrowthInsights(input({ recordedDays: 4 }));
    expect(half.at(-1)?.key).toBe("rhythm-half");

    const slow = buildGrowthInsights(input({ recordedDays: 1 }));
    expect(slow.at(-1)?.key).toBe("rhythm-slow");
  });

  it("连续天数 >= 2 时写进节奏建议", () => {
    const list = buildGrowthInsights(input({ recordedDays: 6, streakDays: 5 }));
    expect(list.at(-1)?.body).toContain("连续 5 天");
  });

  it("最多 3 条；limit 可收紧", () => {
    expect(buildGrowthInsights(input()).length).toBeGreaterThan(0);
    expect(buildGrowthInsights(input()).length).toBeLessThanOrEqual(3);
    expect(buildGrowthInsights(input(), 2)).toHaveLength(2);
    expect(buildGrowthInsights(input(), 0)).toHaveLength(0);
  });

  it("脏数据（NaN / 负数天数）不让建议消失或越界", () => {
    const list = buildGrowthInsights({
      metrics,
      recordedDays: Number.NaN,
      streakDays: -3,
    });
    expect(list.length).toBeGreaterThan(0);
    expect(list.at(-1)?.key).toBe("rhythm-slow");
  });
});
