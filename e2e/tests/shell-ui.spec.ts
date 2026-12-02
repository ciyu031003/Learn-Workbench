import { test, expect } from "../helpers/fixture";
import { hasAuth } from "../helpers/auth";

test.describe("AppShell UI 回归（侧栏 / 顶导下拉 / 弹窗）", () => {
  test("≥1280px 使用 Web 侧栏导航，职业分组链接可达", async ({ app }) => {
    test.skip(!hasAuth(), "未配置 E2E_USERNAME/E2E_PASSWORD");
    const { page } = app!;
    await page.goto("/dashboard");
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(1200);

    // v2.9.0 起 ≥1280px 为侧栏外壳（顶导只在中屏 1024-1279 出现）
    const rail = page.locator('aside[aria-label="Web 主导航"]');
    await expect(rail).toBeVisible();
    await expect(rail.getByRole("link", { name: /岗位诊断/ })).toBeVisible();
    await expect(rail.getByRole("link", { name: /技能树/ })).toBeVisible();
    await expect(rail.getByRole("link", { name: /求职看板/ })).toBeVisible();
    await expect(page.locator("header.app-topnav")).toBeHidden();
  });

  test("中屏顶导：职业下拉在按钮下方展开且不被裁切", async ({ app }) => {
    test.skip(!hasAuth(), "未配置 E2E_USERNAME/E2E_PASSWORD");
    const { page } = app!;
    // 顶导只在 1024-1279 显示：显式设成中屏，避免继承 runner 默认 1489（走侧栏）
    await page.setViewportSize({ width: 1180, height: 900 });
    await page.goto("/dashboard");
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(1500);

    const careerBtn = page.getByRole("button", { name: "职业" }).first();
    await expect(careerBtn).toBeVisible();
    await careerBtn.click();
    await expect(page.getByText("职业画像")).toBeVisible();

    const btnBox = await careerBtn.boundingBox();
    const ddBox = await page.locator("header").first().locator("div.glass.absolute").first().boundingBox();
    expect(btnBox).toBeTruthy();
    expect(ddBox).toBeTruthy();
    // 回归：下拉从职业按钮下方展开（原 bug 是被裁到负坐标），且完整可见
    expect(ddBox!.y).toBeGreaterThanOrEqual(btnBox!.y + btnBox!.height - 2);
    expect(ddBox!.y).toBeGreaterThanOrEqual(0);
    expect(ddBox!.y + ddBox!.height).toBeLessThanOrEqual(900 + 2);
  });

  test("添加自定义弹窗相对视口居中", async ({ app }) => {
    test.skip(!hasAuth(), "未配置 E2E_USERNAME/E2E_PASSWORD");
    const { page } = app!;
    await page.goto("/roadmap");
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(1500);

    await page.getByRole("button", { name: "自定义主题" }).click();
    const dialog = page.locator('[role="dialog"]');
    await expect(dialog).toBeVisible();

    const box = await dialog.boundingBox();
    expect(box).toBeTruthy();
    // 视口尺寸从运行环境取（旧版写死 1489x911，换机器就红）；S6-5 后弹窗 fixed 居中
    const vp = page.viewportSize();
    expect(vp).toBeTruthy();
    const vw = vp!.width;
    const vh = vp!.height;
    const pos = await dialog.evaluate((el) => getComputedStyle(el).position);
    expect(pos).toBe("fixed");
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    expect(Math.abs(cx - vw / 2)).toBeLessThanOrEqual(48);
    expect(Math.abs(cy - vh / 2)).toBeLessThanOrEqual(48);
    // 完全在视口内
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(vw);
    expect(box!.y + box!.height).toBeLessThanOrEqual(vh);
  });
});
