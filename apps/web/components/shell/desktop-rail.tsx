"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ShellData } from "@/lib/shell-data";
import {
  Activity,
  BarChart3,
  BookOpen,
  Briefcase,
  Download,
  Gauge,
  GraduationCap,
  LayoutDashboard,
  ListTodo,
  Map,
  NotebookPen,
  Radar,
  Repeat,
  Rocket,
  Settings,
  type ShellIcon,
} from "@/components/shell/icons";
import { cn } from "@/lib/utils";

interface RailItem {
  href: string;
  label: string;
  en: string;
  icon: ShellIcon;
}

interface RailGroup {
  title: string;
  items: RailItem[];
}

const GROUPS: RailGroup[] = [
  {
    title: "READING ROOM",
    items: [
      { href: "/dashboard", label: "成长驾驶舱", en: "Cockpit", icon: LayoutDashboard },
      { href: "/insights/learning", label: "学习洞察", en: "Learning", icon: BarChart3 },
    ],
  },
  {
    title: "LEARNING",
    items: [
      { href: "/roadmap", label: "路线图", en: "Roadmap", icon: Map },
      { href: "/tasks", label: "今日任务", en: "Today", icon: ListTodo },
      { href: "/learn", label: "课程库", en: "Library", icon: BookOpen },
      { href: "/logs", label: "学习日志", en: "Journal", icon: NotebookPen },
    ],
  },
  {
    title: "CAREER",
    items: [
      { href: "/career", label: "岗位诊断", en: "Diagnosis", icon: Rocket },
      { href: "/career/skills", label: "技能树", en: "Skills", icon: GraduationCap },
      { href: "/career/radar", label: "就业雷达", en: "Radar", icon: Radar },
      { href: "/career/applications", label: "求职看板", en: "Pipeline", icon: Briefcase },
    ],
  },
  {
    title: "LIFE",
    items: [
      { href: "/wellbeing", label: "健康总览", en: "Wellbeing", icon: Activity },
      { href: "/habits", label: "习惯打卡", en: "Habits", icon: Repeat },
      { href: "/trackers", label: "领域记录", en: "Trackers", icon: Gauge },
    ],
  },
];

/** 最长前缀优先：/career/skills 只点亮“技能树”，不同时点亮“岗位诊断”。 */
function resolveActive(pathname: string): string | null {
  const all = [...GROUPS.flatMap((group) => group.items), { href: "/settings" }];
  const matches = all
    .filter((item) => pathname === item.href || pathname.startsWith(item.href + "/"))
    .sort((a, b) => b.href.length - a.href.length);
  return matches[0]?.href ?? null;
}

export function DesktopRail({ date, shell }: { date: string; shell: ShellData }) {
  const pathname = usePathname();
  const active = resolveActive(pathname);
  const domain = shell.domains.find((item) => item.careerKey === shell.currentCareer) ?? shell.domains[0];
  const displayName = shell.user.displayName || shell.user.username;

  return (
    <aside className="web-rail" aria-label="Web 主导航">
      <div className="flex h-full w-full flex-col">
        <Link href="/dashboard" className="group flex items-center gap-3 px-5 pb-6 pt-5">
          <Image src="/app-icon.png" alt="" width={34} height={34} className="h-8 w-8 rounded-[10px]" />
          <span className="min-w-0">
            <span className="ws-display block text-[1.05rem] leading-none tracking-tight">学习工作台</span>
            <span className="mt-1 block font-mono text-[8.5px] uppercase tracking-[0.18em] text-muted-foreground">
              DATA WORKBENCH
            </span>
          </span>
        </Link>

        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          {GROUPS.map((group) => (
            <div key={group.title} className="mb-5">
              <p className="px-2 pb-2 font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/70">
                {group.title}
              </p>
              <div className="flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const on = active === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={on ? "page" : undefined}
                      className={cn(
                        "group relative flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] transition-colors",
                        on
                          ? "bg-primary/10 font-semibold text-foreground"
                          : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                      )}
                    >
                      {on ? <span className="absolute inset-y-2 start-0 w-[2px] rounded-full bg-primary" aria-hidden /> : null}
                      <item.icon className={cn("size-4 shrink-0", on ? "text-primary" : "text-muted-foreground/80")} />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground/55 opacity-0 transition-opacity group-hover:opacity-100">
                        {item.en}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-border px-4 py-4">
          <Link
            href="/settings"
            className={cn(
              "flex items-center gap-2 rounded-xl px-2 py-2 text-[13px] transition-colors",
              active === "/settings" ? "bg-primary/10 font-semibold text-foreground" : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
            )}
          >
            <Settings className="size-4" />
            设置
          </Link>
          {shell.downloadUrl ? (
            <a
              href={shell.downloadUrl}
              className="mt-1 flex items-center gap-2 rounded-xl px-2 py-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
            >
              <Download className="size-4" />
              下载移动端
            </a>
          ) : null}

          <div className="mt-3 rounded-2xl border border-border bg-muted/35 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0">
                <span className="block truncate text-[12px] font-semibold">{displayName}</span>
                <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">{domain?.name ?? "学习路线"}</span>
              </span>
              <span className="ws-number shrink-0 text-[1.1rem] leading-none">{shell.overallPercent}%</span>
            </div>
            <div className="mt-2.5 h-[3px] overflow-hidden rounded-full bg-border">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(2, shell.overallPercent)}%` }} />
            </div>
            <p className="mt-2 flex items-center justify-between font-mono text-[8.5px] uppercase tracking-[0.12em] text-muted-foreground">
              <span>{date || "TODAY"}</span>
              <span>LOCAL-FIRST</span>
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}
