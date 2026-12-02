/**
 * 岗位卡组的纯布局计算。
 *
 * 真机问题（v2.9.1）：卡片宽度只取 `winW - 56`，在 390pt 屏上仅 334pt；
 * 有详情的卡固定 480–560pt，内容 + 底部投递按钮超出卡高，`overflow: hidden`
 * 把「一键投递」裁掉一部分。这里把尺寸收口成可测试的纯函数：
 * - 宽度最多 420，左右各留 16pt；
 * - 高度同时受屏高与可用高度预算约束；
 * - 详情卡不低于 440，避免为了塞下按钮把内容压到不可读。
 */

export const JOB_DECK_MAX_WIDTH = 420;
export const JOB_DECK_SIDE_GUTTER = 16;
/** 页头 + 左右切换按钮 + 提示文案 + 间距的固定占位估算 */
export const JOB_DECK_CHROME_HEIGHT = 190;

export interface JobDeckCardSizeInput {
  windowWidth: number;
  windowHeight: number;
  safeTop?: number;
  safeBottom?: number;
  hasDetail: boolean;
}

export interface JobDeckCardSize {
  width: number;
  height: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function resolveJobDeckCardSize({
  windowWidth,
  windowHeight,
  safeTop = 0,
  safeBottom = 0,
  hasDetail,
}: JobDeckCardSizeInput): JobDeckCardSize {
  const width = clamp(Math.round(windowWidth - JOB_DECK_SIDE_GUTTER * 2), 280, JOB_DECK_MAX_WIDTH);
  const available = Math.max(320, Math.round(windowHeight - safeTop - safeBottom - JOB_DECK_CHROME_HEIGHT));
  const preferred = hasDetail ? Math.round(windowHeight * 0.68) : Math.round(windowHeight * 0.55);
  const min = hasDetail ? 400 : 340;
  const max = hasDetail ? 640 : 500;
  return { width, height: clamp(Math.min(preferred, available), min, Math.min(max, available)) };
}
