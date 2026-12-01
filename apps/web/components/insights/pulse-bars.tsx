import { cn } from "@/lib/utils";
import type { PulseDay } from "@/lib/insight-model";

/** 28 天学习节奏柱状图：最后 7 天加深，今天单独标记。 */
export function PulseBars({
  days,
  className,
  height = 132,
}: {
  days: PulseDay[];
  className?: string;
  height?: number;
}) {
  if (days.length === 0) {
    return (
      <div
        className={cn("flex items-center justify-center rounded-2xl border border-dashed border-border text-sm text-muted-foreground", className)}
        style={{ height }}
      >
        还没有专注记录
      </div>
    );
  }
  const max = Math.max(25, ...days.map((day) => day.focusMinutes));
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-end gap-[3px]" style={{ height }} aria-hidden>
        {days.map((day, index) => {
          const ratio = Math.max(0, Math.min(1, day.focusMinutes / max));
          const recent = index >= days.length - 7;
          const today = index === days.length - 1;
          return (
            <div key={day.date} className="group relative flex h-full flex-1 items-end">
              <div
                className={cn(
                  "w-full rounded-t-[3px] transition-colors",
                  today
                    ? "bg-accent"
                    : recent
                      ? "bg-primary/70 group-hover:bg-primary"
                      : "bg-primary/22 group-hover:bg-primary/40"
                )}
                style={{ height: `${Math.max(day.focusMinutes > 0 ? 6 : 2, ratio * 100)}%` }}
                title={`${day.date.slice(5)} · ${day.focusMinutes} 分钟`}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
        <span>FROM {days[0]?.date.slice(5).replace("-", ".")}</span>
        <span>近 7 天 · 加深</span>
        <span>今天</span>
      </div>
    </div>
  );
}
