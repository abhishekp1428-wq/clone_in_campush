import { MetricCard } from "../components/MetricCard";
import { type MetricItem } from "../data";
import { Target, Users, Flame, MessageSquareHeart } from "lucide-react";

const CMO_METRICS: MetricItem[] = [
  {
    id: "k_factor",
    label: "Viral Loop K-Factor",
    value: "1.42",
    delta: "+0.18",
    isPositive: true,
    subtext: "Self-sustaining exponential viral growth",
    sparkline: [1.05, 1.12, 1.2, 1.28, 1.35, 1.42],
  },
  {
    id: "onboarding_completion",
    label: "Onboarding Funnel Rate",
    value: "78.4%",
    delta: "+9.2%",
    isPositive: true,
    subtext: "End-to-end completion rate",
    sparkline: [62, 65, 68, 71, 74, 78.4],
  },
  {
    id: "confessions_wall_daily",
    label: "Confessions Created / Day",
    value: "1,240",
    delta: "+42.1%",
    isPositive: true,
    subtext: "Phase 17 anonymous campus posts",
    sparkline: [520, 680, 810, 950, 1100, 1240],
  },
  {
    id: "duo_invitations_shared",
    label: "Duo Room Invites Sent",
    value: "8,920",
    delta: "+28.7%",
    isPositive: true,
    subtext: "Cinema, Music & Hangout activities",
    sparkline: [4800, 5600, 6400, 7200, 8100, 8920],
  },
];

const FUNNEL_STAGES = [
  {
    step: 1,
    name: "Campus Email OTP Verified",
    count: 26500,
    pct: 100,
    drop: "0%",
    sub: "Domain whitelist check",
  },
  {
    step: 2,
    name: "Face Liveness Verified",
    count: 24115,
    pct: 91.0,
    drop: "-9.0%",
    sub: "AWS Rekognition anti-spoof check",
  },
  {
    step: 3,
    name: "Profile Created & Photos Uploaded",
    count: 21940,
    pct: 82.8,
    drop: "-8.2%",
    sub: "Prompts, rhythm & photos added",
  },
  {
    step: 4,
    name: "First Discover Like / Confession Loved",
    count: 20780,
    pct: 78.4,
    drop: "-4.4%",
    sub: "Active engagement initiated",
  },
];

export function CmoView() {
  return (
    <div className="space-y-8">
      {/* Top Row: Growth KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CMO_METRICS.map((metric) => (
          <MetricCard
            key={metric.id}
            item={metric}
            accentClass="ring-indigo-500/20 hover:ring-indigo-500/40"
          />
        ))}
      </div>

      {/* Main Grid: Onboarding Conversion Funnel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Funnel Drop-off (2 cols) */}
        <div className="lg:col-span-2 rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10 backdrop-blur-xl">
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div>
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Target className="h-5 w-5 text-indigo-400" />
                4-Stage Onboarding Conversion Funnel
              </h2>
              <p className="text-xs text-white/50">
                Tracking friction points from initial campus email input to first mutual match
              </p>
            </div>
            <span className="rounded-full bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-300 ring-1 ring-indigo-500/20">
              78.4% Final Conversion
            </span>
          </div>

          <div className="mt-6 space-y-5">
            {FUNNEL_STAGES.map((stage) => (
              <div key={stage.step} className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 font-mono text-[11px] font-bold text-white">
                      {stage.step}
                    </span>
                    <span className="font-semibold text-white">{stage.name}</span>
                    <span className="text-[10px] text-white/40 font-mono">({stage.sub})</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono">
                    <span className="text-white/60">{stage.count.toLocaleString()} students</span>
                    <span className="font-bold text-indigo-400">{stage.pct}%</span>
                    <span className="text-[10px] text-rose-400">{stage.drop}</span>
                  </div>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-500"
                    style={{ width: `${stage.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Viral Growth & Wall Engagement Highlights */}
        <div className="space-y-6">
          <div className="rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10 backdrop-blur-xl">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2 pb-4 border-b border-white/10">
              <Flame className="h-5 w-5 text-indigo-400" />
              Campus Virality Drivers
            </h2>

            <div className="mt-5 space-y-4 text-xs">
              <div className="rounded-xl bg-white/[0.04] p-3.5 ring-1 ring-white/10">
                <div className="flex items-center justify-between text-white font-semibold">
                  <span className="flex items-center gap-1.5">
                    <MessageSquareHeart className="h-4 w-4 text-rose-400" />
                    Confessions Virality
                  </span>
                  <span className="text-emerald-400 font-mono font-bold">+58%</span>
                </div>
                <p className="mt-1 text-[11px] text-white/60">
                  Anonymous posts liked over 5 times generate 3.2 organic app installs.
                </p>
              </div>

              <div className="rounded-xl bg-white/[0.04] p-3.5 ring-1 ring-white/10">
                <div className="flex items-center justify-between text-white font-semibold">
                  <span className="flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-indigo-400" />
                    Ambassador Referrals
                  </span>
                  <span className="text-emerald-400 font-mono font-bold">+24%</span>
                </div>
                <p className="mt-1 text-[11px] text-white/60">
                  Campus ambassadors in hostel networks yield a 94% verification rate.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
