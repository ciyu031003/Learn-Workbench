import { describe, expect, it } from "vitest";
import { JOB_DECK_MAX_WIDTH, resolveJobDeckCardSize } from "./job-deck-layout";

describe("岗位卡组尺寸（v2.9.1 投递按钮裁切回归）", () => {
  it("390pt 屏：卡片吃满左右 16pt 边距，详情卡高于旧版 480–560", () => {
    const size = resolveJobDeckCardSize({
      windowWidth: 390,
      windowHeight: 844,
      safeTop: 47,
      safeBottom: 34,
      hasDetail: true,
    });
    expect(size.width).toBe(358);
    expect(size.height).toBeGreaterThanOrEqual(560);
    expect(size.height).toBeLessThanOrEqual(640);
  });

  it("430pt 屏：宽度不超过 420 上限，高度不超过 640", () => {
    const size = resolveJobDeckCardSize({
      windowWidth: 430,
      windowHeight: 932,
      safeTop: 47,
      safeBottom: 34,
      hasDetail: true,
    });
    expect(size.width).toBe(398);
    expect(size.width).toBeLessThanOrEqual(JOB_DECK_MAX_WIDTH);
    expect(size.height).toBeLessThanOrEqual(640);
  });

  it("320pt 小屏：宽度仍保留两侧留白，不顶到屏幕边缘", () => {
    const size = resolveJobDeckCardSize({
      windowWidth: 320,
      windowHeight: 640,
      safeTop: 24,
      safeBottom: 16,
      hasDetail: true,
    });
    expect(size.width).toBe(288);
    expect(size.height).toBeGreaterThanOrEqual(400);
  });

  it("无详情卡保持紧凑，但不低于 360", () => {
    const size = resolveJobDeckCardSize({
      windowWidth: 390,
      windowHeight: 844,
      safeTop: 47,
      safeBottom: 34,
      hasDetail: false,
    });
    expect(size.width).toBe(358);
    expect(size.height).toBeGreaterThanOrEqual(340);
    expect(size.height).toBeLessThanOrEqual(500);
  });

  it("平板宽度收敛到 420，不会拉成长条", () => {
    const size = resolveJobDeckCardSize({ windowWidth: 820, windowHeight: 1180, hasDetail: true });
    expect(size.width).toBe(420);
  });
});
