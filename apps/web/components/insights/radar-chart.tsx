import { cn } from "@/lib/utils";

export interface RadarPoint {
  key: string;
  label: string;
  value: number;
  detail?: string;
}

/**
 * 四维能力雷达（纯 SVG，无图表库）。
 * 保持 Web 首屏轻量：不引入额外 chunk，也能完全跟随纸面/深色主题。
 */
export function CapabilityRadar({
  points,
  size = 260,
  className,
}: {
  points: RadarPoint[];
  size?: number;
  className?: string;
}) {
  const safe = points.slice(0, 6);
  if (safe.length < 3) {
    return (
      <div className={cn("flex h-[220px] items-center justify-center text-sm text-muted-foreground", className)}>
        至少需要 3 个维度才能绘制能力雷达
      </div>
    );
  }
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.33;
  const angle = (index: number) => (Math.PI * 2 * index) / safe.length - Math.PI / 2;
  const pointAt = (index: number, ratio: number) => {
    const a = angle(index);
    return [cx + Math.cos(a) * radius * ratio, cy + Math.sin(a) * radius * ratio] as const;
  };
  const polygon = (ratio: number) =>
    safe.map((_, index) => pointAt(index, ratio).join(",")).join(" ");
  const valuePolygon = safe
    .map((point, index) => pointAt(index, Math.max(0, Math.min(100, point.value)) / 100).join(","))
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className={cn("h-auto w-full max-w-[300px]", className)}
      role="img"
      aria-label="能力雷达"
    >
      {[0.25, 0.5, 0.75, 1].map((ratio) => (
        <polygon
          key={ratio}
          points={polygon(ratio)}
          fill="none"
          stroke="var(--color-border)"
          strokeWidth={ratio === 1 ? 1.2 : 0.8}
          strokeDasharray={ratio === 1 ? undefined : "3 5"}
        />
      ))}
      {safe.map((_, index) => {
        const [x, y] = pointAt(index, 1);
        return <line key={index} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--color-border)" strokeWidth={0.8} />;
      })}
      <polygon
        points={valuePolygon}
        fill="color-mix(in srgb, var(--color-primary) 18%, transparent)"
        stroke="var(--color-primary)"
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      {safe.map((point, index) => {
        const [x, y] = pointAt(index, Math.max(0, Math.min(100, point.value)) / 100);
        return <circle key={point.key} cx={x} cy={y} r={2.6} fill="var(--color-primary)" />;
      })}
      {safe.map((point, index) => {
        const [x, y] = pointAt(index, 1.24);
        const anchor = Math.abs(x - cx) < 4 ? "middle" : x > cx ? "start" : "end";
        return (
          <g key={`label-${point.key}`}>
            <text
              x={x}
              y={y - 3}
              textAnchor={anchor}
              fontSize={10.5}
              fill="var(--color-muted-foreground)"
              fontFamily="var(--font-mono, monospace)"
              letterSpacing="0.08em"
            >
              {point.label}
            </text>
            <text
              x={x}
              y={y + 9}
              textAnchor={anchor}
              fontSize={12}
              fontWeight={600}
              fill="var(--color-foreground)"
              fontFamily="var(--font-sans)"
            >
              {Math.round(point.value)}%
            </text>
          </g>
        );
      })}
    </svg>
  );
}
