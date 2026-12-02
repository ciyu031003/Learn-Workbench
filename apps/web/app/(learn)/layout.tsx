import Image from "next/image";
import Link from "next/link";
import { currentUser } from "@/lib/session";

/**
 * 学习内容区路由组（S3-3）：公开只读内容，不挂 AppShell（省 200KB+ 客户端 shell 体积），
 * 只保留一条轻量服务端导航，避免匿名读者"进来出不去"。
 */
export default async function LearnGroupLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser().catch(() => null);
  return (
    <div className="min-h-dvh bg-[var(--color-canvas)] text-[var(--color-text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--color-border)]/70 bg-[var(--color-canvas)]/85 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-[1880px] items-center justify-between gap-4 px-4 py-3 sm:px-6 2xl:px-8">
          <Link href="/learn" className="group flex min-w-0 items-center gap-2.5">
            {/* icon-scale-ok 品牌 logo 32px，非图标体系 */}
            <Image src="/app-icon.png" alt="" width={32} height={32} className="size-8 shrink-0 rounded-[9px]" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold leading-tight tracking-tight text-[var(--color-text)]">
                学习内容库
              </span>
              <span className="block font-mono text-[9px] uppercase tracking-[0.18em] text-[var(--color-muted-foreground)]">
                Content Library
              </span>
            </span>
          </Link>
          <nav className="flex items-center gap-1 text-[13px] text-[var(--color-muted-foreground)]">
            <Link href="/dashboard" className="rounded-lg px-2.5 py-1.5 transition-colors hover:bg-[var(--color-card)] hover:text-[var(--color-text)]">
              成长驾驶舱
            </Link>
            <Link href="/insights/learning" className="rounded-lg px-2.5 py-1.5 transition-colors hover:bg-[var(--color-card)] hover:text-[var(--color-text)]">
              学习洞察
            </Link>
            <Link href="/tasks" className="hidden rounded-lg px-2.5 py-1.5 transition-colors hover:bg-[var(--color-card)] hover:text-[var(--color-text)] sm:inline-flex">
              今日任务
            </Link>
            {user ? (
              <Link
                href="/settings"
                className="ms-1 inline-flex max-w-[10rem] items-center gap-2 rounded-lg border border-[var(--color-border)] px-2.5 py-1.5 text-[var(--color-text)] transition-colors hover:bg-[var(--color-card)]"
              >
                <span className="size-1.5 rounded-full bg-[var(--color-success,#15803d)]" aria-hidden />
                <span className="truncate">{user.displayName || user.username}</span>
              </Link>
            ) : (
              <Link href="/login" className="ms-1 rounded-lg bg-[var(--color-primary)] px-3 py-1.5 font-medium text-[var(--color-primary-foreground,#fff)] transition-opacity hover:opacity-90">
                登录
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1880px] px-3 pb-16 sm:px-5 2xl:px-2">{children}</main>
    </div>
  );
}
