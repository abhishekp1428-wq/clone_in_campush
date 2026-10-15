import { ArrowUpRight, ArrowDownRight } from "lucide-react";
import { type MetricItem } from "../data";

interface MetricCardProps {
  item: MetricItem;
  accentClass?: string;
}

export function MetricCard({ item, accentClass = "border-white/10" }: MetricCardProps) {
  const minVal = Math.min(...item.sparkline);
  const maxVal = Math.max(...item.sparkline);
  const range = maxVal - minVal || 1;
  const points = item.sparkline
    .map((v, i) => {
      const x = (i / (item.sparkline.length - 1)) * 100;
      const y = 30 - ((v - minVal) / range) * 24;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-white/[0.03] p-5 ring-1 ${accentClass} backdrop-blur-xl transition duration-200 hover:bg-white/[0.05]`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wider text-white/50">
          {item.label}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
            item.isPositive
              ? "bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30"
              : "bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/30"
          }`}
        >
          {item.isPositive ? (
            <ArrowUpRight className="h-3 w-3 stroke-[2.5]" />
          ) : (
            <ArrowDownRight className="h-3 w-3 stroke-[2.5]" />
          )}
          {item.delta}
        </span>
      </div>

      <div className="mt-3 flex items-baseline justify-between">
        <div>
          <div className="font-display text-3xl font-bold tracking-tight text-white">
            {item.value}
          </div>
          <div className="mt-1 text-xs text-white/40">{item.subtext}</div>
        </div>

        {/* Mini SVG Sparkline */}
        <div className="h-9 w-20 shrink-0">
          <svg viewBox="0 0 100 32" className="h-full w-full overflow-visible">
            <polyline
              fill="none"
              stroke={item.isPositive ? "#10B981" : "#F43F5E"}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={points}
            />
          </svg>
        </div>
      </div>
    </div>
  );
}
