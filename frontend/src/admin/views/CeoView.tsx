import { MetricCard } from "../components/MetricCard";
import { type MetricItem, CAMPUS_PENETRATION_DATA } from "../data";
import { Sparkles, HeartHandshake, Compass } from "lucide-react";

const CEO_METRICS: MetricItem[] = [
  {
    id: "verified_students",
    label: "Verified Students",
    value: "20,780",
    delta: "+24.8%",
    isPositive: true,
    subtext: "Across 5 premier campuses",
    sparkline: [12000, 14200, 15800, 17100, 18900, 20780],
  },
  {
    id: "dau_mau_ratio",
    label: "DAU / MAU Stickiness",
    value: "49.2%",
    delta: "+6.1%",
    isPositive: true,
    subtext: "Industry benchmark is ~28%",
    sparkline: [38, 41, 42, 45, 47, 49.2],
  },
  {
    id: "active_duos",
    label: "Active Duo Rooms",
    value: "4,192",
    delta: "+19.4%",
    isPositive: true,
    subtext: "64.2% match-to-chat conversion",
    sparkline: [2800, 3100, 3450, 3720, 3950, 4192],
  },
  {
    id: "matches_made",
    label: "Mutual Matches Made",
    value: "32,840",
    delta: "+31.2%",
    isPositive: true,
    subtext: "Average 4.2 matches / active student",
    sparkline: [18000, 21000, 24500, 27800, 30100, 32840],
  },
];

export function CeoView() {
  return (
    <div className="space-y-8">
      {/* Top Row: Core KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CEO_METRICS.map((metric) => (
          <MetricCard
            key={metric.id}
            item={metric}
            accentClass="ring-rose-500/20 hover:ring-rose-500/40"
          />
        ))}
      </div>

      {/* Main Grid: Campus Growth & Duo Room Engagement */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Campus Growth Matrix (2 cols) */}
        <div className="lg:col-span-2 rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10 backdrop-blur-xl">
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div>
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Compass className="h-5 w-5 text-rose-400" />
                Campus Penetration & Density Matrix
              </h2>
              <p className="text-xs text-white/50">
                Enrollment adoption rates across whitelisted university domains
              </p>
            </div>
            <span className="rounded-full bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-400 ring-1 ring-rose-500/20">
              5 Active Campuses
            </span>
          </div>

          <div className="mt-5 space-y-4">
            {CAMPUS_PENETRATION_DATA.map((campus) => (
              <div key={campus.code} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{campus.name}</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-white/60">
                      {campus.code}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-white/70">
                    <span>
                      {campus.enrolled.toLocaleString()} /{" "}
                      {campus.totalStudents.toLocaleString()} students
                    </span>
                    <span className="font-bold text-rose-400">
                      {campus.penetrationRate}%
                    </span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-rose-500 to-pink-500 transition-all duration-500"
                    style={{ width: `${campus.penetrationRate}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Strategic Pulse / Retention Scorecard */}
        <div className="rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10 backdrop-blur-xl flex flex-col justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2 pb-4 border-b border-white/10">
              <Sparkles className="h-5 w-5 text-amber-400" />
              Retention Cohort Pulse
            </h2>

            <div className="mt-5 space-y-4">
              <div className="rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/10">
                <div className="flex items-center justify-between text-xs text-white/60">
                  <span>Day 1 Retention</span>
                  <span className="font-mono font-bold text-emerald-400">72.4%</span>
                </div>
                <div className="mt-2 h-1.5 w-full rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: "72.4%" }} />
                </div>
              </div>

              <div className="rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/10">
                <div className="flex items-center justify-between text-xs text-white/60">
                  <span>Day 7 Retention</span>
                  <span className="font-mono font-bold text-emerald-400">54.1%</span>
                </div>
                <div className="mt-2 h-1.5 w-full rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: "54.1%" }} />
                </div>
              </div>

              <div className="rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/10">
                <div className="flex items-center justify-between text-xs text-white/60">
                  <span>Day 30 Retention</span>
                  <span className="font-mono font-bold text-emerald-400">41.8%</span>
                </div>
                <div className="mt-2 h-1.5 w-full rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: "41.8%" }} />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 rounded-xl bg-gradient-to-br from-rose-500/10 to-pink-500/5 p-4 ring-1 ring-rose-500/20">
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
              <HeartHandshake className="h-4 w-4" />
              North Star Verdict
            </div>
            <p className="mt-1 text-xs text-white/70 leading-relaxed">
              Duo Room activities (Music Swap & Cinema Pick) drive +34% higher 30-day retention compared to pure text chat.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
