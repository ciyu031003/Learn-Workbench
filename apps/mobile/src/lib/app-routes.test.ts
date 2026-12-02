import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * B0 · 路由表快照（v17 阶段 B 的安全网）
 *
 * 导航栈重构把 app/ 下的 hub 页移进了 `(tabs)/` 分组、并把次级页从
 * '<Tabs href:null>' 改为根 '<Stack>' 的注册。这次改动**承诺 URL 完全不变** ——
 * 本测试把承诺变成可验证：直接扫描 `src/app` 推导路由集合，与固定清单逐一比对。
 *
 * 迁移前后都应是这 27 条（顺序无关）：
 *   /                                 /dashboard
 *   /today /learn /career /wellness /settings
 *   /jobs /roadmap /tasks /logs /market /radar /applications /resume /resume-preview
 *   /certificates /interview /phase/[id] /account-security /domain-manager
 *   /trackers /sports-card /habits /workout /nutrition /diagnostics
 *   /study-stats（v1.33.0 新增：学习统计从弹层升级为独立全屏页）
 *   /quiz/review（本次新增：到期复习 + 错题统一入口）
 *   /trends（v1.45 新增：饮食趋势从底部弹层升级为独立全屏页，含运动 / 训练负荷）
 *   /workout-add（v1.47 新增：记录/编辑训练从抽屉升级为独立全屏页）
 *   /exam-408-card /exam-408-question（P3-1 新增：408 速记卡 / 真题详情页）
 *   /exam-408-paper-history（P3-2 新增：408 套卷历史成绩页）
 *   /job-detail /jobs-favorites（P3-3A 新增：岗位详情页 / 我的收藏）
 *   /growth-insights（2026-11 新增：成长页重构，五个数据模块整块搬到「数据看板」二级页）
 *
 * 若以后真的要新增/删除页面，改这里即等于显式声明"路由表变了"。
 */
const APP_DIR = path.resolve(__dirname, "..", "app");

const EXPECTED_ROUTES = [
  "/",
  "/account-security",
  "/ai-settings",
  "/applications",
  // 2026-11 新增：全屏沉浸式登录 / 注册（我的页与岗位投递共用）
  "/auth",
  "/career",
  "/certificates",
  "/dashboard",
  "/diagnostics",
  "/domain-manager",
  "/growth-insights",
  "/exam-408",
  // v2.9.3：408 学习法（预习 → 刷题 → 复盘 → 间隔复习）
  "/exam-408-method",
  // P3-1：408 速记卡详情 / 真题详情（搜索与知识点页命中后进入）
  "/exam-408-card",
  // P3-2：408 套卷历史成绩（mobile-paper 提供页面）
  "/exam-408-paper-history",
  "/exam-408-question",
  "/exam-408-study",
  "/exam-408-study-read",
  // v1.55：408 逐帧演示目录 / 播放器（task-14）
  "/exam-408-viz",
  "/exam-408-viz-player",
  "/exam-408-drill",
  "/habits",
  "/health-baseline",
  "/interview",
  // P3-3A：岗位详情页 / 我的收藏（招花列表点卡片、收藏 icon 进入）
  // 2026-11 新增：岗位 3D 卡组（职业 hub「卡片浏览」进入）
  "/job-deck",
  "/job-detail",
  "/jobs",
  "/jobs-favorites",
  "/learn",
  "/logs",
  "/market",
  "/nutrition",
  "/nutrition-add",
  "/phase/[id]",
  "/privacy",
  "/quiz",
  "/quiz/408",
  "/quiz/408-point",
  "/quiz/[slug]",
  "/quiz/chapter",
  "/quiz/paper/[year]",
  "/quiz/paper-session",
  "/quiz/read",
  "/quiz/review",
  "/quiz/session",
  "/radar",
  "/resume",
  "/resume-preview",
  "/roadmap",
  "/search",
  "/settings",
  // v2.3：睡眠详情页（健康页睡眠卡 / 指标格进入；非 Tab）
  "/sleep",
  "/sleep-add",
  "/sports-card",
  "/study-stats",
  "/tasks",
  "/today",
  "/trackers",
  "/trends",
  "/wellness",
  "/workout",
  "/workout-add",
];

/** 文件相对路径 → 路由路径；返回 null 表示不产生路由（布局文件 / expo 特殊文件） */
function routeOf(relative: string): string | null {
  const segments = relative
    .split(/[\\/]/)
    .filter(Boolean)
    .map((s) => s.replace(/\.(tsx|ts|jsx|js)$/, ""));
  // 括号分组不进 URL；以 + 开头的是 expo-router 特殊文件（+not-found / +html）
  const visible = segments.filter((s) => !/^\(.+\)$/.test(s) && !s.startsWith("+"));
  if (visible.length === 0) return null;
  const last = visible[visible.length - 1];
  if (last.startsWith("_")) return null; // _layout
  const parts = visible.slice();
  if (last === "index") parts.pop();
  const route = "/" + parts.join("/");
  return route === "/" ? "/" : route;
}

function collect(dir: string, base = ""): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? base + "/" + entry.name : entry.name;
    if (entry.isDirectory()) out.push(...collect(path.join(dir, entry.name), rel));
    else out.push(rel);
  }
  return out;
}

describe("app 路由表快照（阶段 B 迁移后 URL 未变）", () => {
  it("扫描 src/app 得到的路由集合与固定清单完全一致", () => {
    const actual = collect(APP_DIR)
      .map(routeOf)
      .filter((r): r is string => r !== null)
      .sort();
    // 失败时把两边都打印出来，便于直接对照
    expect(actual, `实际路由：\n${actual.join("\n")}\n\n期望路由：\n${EXPECTED_ROUTES.join("\n")}`).toEqual(
      [...EXPECTED_ROUTES].sort()
    );
  });

  it("hub 页确实在 (tabs) 分组内，子页留在 app 根", () => {
    const hubs = ["today", "learn", "career", "wellness", "settings", "index", "dashboard"];
    for (const h of hubs) {
      expect(fs.existsSync(path.join(APP_DIR, "(tabs)", h + ".tsx")), h + " 应在 (tabs)/ 内").toBe(true);
      expect(fs.existsSync(path.join(APP_DIR, h + ".tsx")), h + " 不应留在 app 根").toBe(false);
    }
    for (const sub of ["tasks", "jobs", "habits", "workout", "nutrition", "diagnostics"]) {
      expect(fs.existsSync(path.join(APP_DIR, sub + ".tsx")), sub + " 应留在 app 根（Stack 的子页）").toBe(true);
    }
  });

  it("(tabs) 分组不产生额外的 URL 片段", () => {
    const routes = collect(APP_DIR)
      .map(routeOf)
      .filter((r): r is string => r !== null);
    expect(routes.some((r) => r.includes("(tabs)"))).toBe(false);
  });
});
