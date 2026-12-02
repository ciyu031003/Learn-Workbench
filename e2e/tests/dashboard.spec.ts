import { test, expect } from "../helpers/fixture";
import { hasAuth } from "../helpers/auth";
import { hasHydrationError } from "../helpers/collect";

/**
 * 业务日期按东八区计算（与 App / 后端一致）。
 * 旧实现用 runner 的 UTC 日期：CST 00:00-08:00 会差一天，CI 在此时段必红。
 */
function shanghaiToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

test.describe("/dashboard 首页", () => {
  test("无水合错误，桌面侧栏显示业务日期，主标题有内容", async ({ app }) => {
    test.skip(!hasAuth(), "未配置 E2E_USERNAME/E2E_PASSWORD");
    const { page, collector } = app!;
    await page.goto("/dashboard");
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(2000);

    // 1) 无水合 / console 错误
    expect(collector.errors).toEqual([]);
    expect(hasHydrationError(collector.errors)).toBe(false);

    const today = shanghaiToday();

    // 2) ≥1280px 的桌面外壳是侧栏：业务日期在侧栏用户卡底部（YYYY-MM-DD）
    const rail = page.locator('aside[aria-label="Web 主导航"]');
    await expect(rail).toBeVisible();
    await expect(rail.getByText(today, { exact: true })).toBeVisible();

    // 3) 驾驶舱页头日期（2026 年 12 月 3 日）
    const [year, month, day] = today.split("-").map((value) => Number(value));
    await expect(page.getByText(`${year} 年 ${month} 月 ${day} 日`).first()).toBeVisible();

    // 4) 主标题：v2.9.0 起由真实数据生成诊断标题（空态回落到问候语），只断言有实际内容
    const h1 = page.locator("h1").first();
    await expect(h1).toBeVisible();
    await expect(h1).toContainText(/.{4,}/);
  });
});
