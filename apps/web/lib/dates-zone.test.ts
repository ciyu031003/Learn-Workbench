import { describe, expect, it } from "vitest";
import { formatDateInZone, formatDateTimeInZone, formatTimeInZone } from "@learn-workbench/shared/dates";

/**
 * 水合安全的时间格式化（2026-12-03 React #418 事故回归）。
 *
 * 事故：dashboard 的「生成于 …」用 toLocaleString()，容器 TZ=+8、CI 浏览器 TZ=UTC，
 * SSR 文本与水合文本不一致 → React #418。
 * 契约：无论运行环境时区如何，绝对时间一律按东八区渲染。
 */
describe("formatDateTimeInZone（东八区固定口径）", () => {
  it("UTC 17:30 → 东八区次日 01:30", () => {
    expect(formatDateTimeInZone("2026-12-03T17:30:00.000Z")).toBe("2026-12-04 01:30");
    expect(formatDateTimeInZone("2026-12-03T17:30:00.000Z", true)).toBe("2026-12-04 01:30:00");
  });

  it("日期 / 时间拆分同源", () => {
    const iso = "2026-12-03T00:00:00.000Z";
    expect(formatDateInZone(iso)).toBe("2026-12-03");
    expect(formatTimeInZone(iso)).toBe("08:00");
  });

  it("午夜输出 00 而不是 24", () => {
    expect(formatTimeInZone("2026-12-02T16:00:00.000Z")).toBe("00:00");
  });

  it("空值 / 坏值返回占位符，不抛异常", () => {
    expect(formatDateTimeInZone(null)).toBe("—");
    expect(formatDateTimeInZone("not-a-date")).toBe("—");
    expect(formatDateInZone(undefined)).toBe("—");
    expect(formatTimeInZone("")).toBe("—");
  });
});
