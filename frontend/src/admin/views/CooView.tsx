import { useState } from "react";
import { MetricCard } from "../components/MetricCard";
import {
  type MetricItem,
  type ModerationCase,
  INITIAL_MODERATION_CASES,
} from "../data";
import {
  ShieldAlert,
  Clock,
  CheckCircle2,
  XCircle,
  EyeOff,
  Server,
  AlertTriangle,
} from "lucide-react";

const COO_METRICS: MetricItem[] = [
  {
    id: "median_ttr",
    label: "Median Time to Resolution",
    value: "8.4 min",
    delta: "-32.1%",
    isPositive: true,
    subtext: "Target SLA is < 15.0 min",
    sparkline: [18.2, 15.0, 12.4, 10.8, 9.2, 8.4],
  },
  {
    id: "autohide_triggers",
    label: "Auto-Hide Trigger Rate",
    value: "99.4%",
    delta: "+0.4%",
    isPositive: true,
    subtext: "D8 rule (3 reports auto-hides content)",
    sparkline: [98.1, 98.6, 98.9, 99.1, 99.2, 99.4],
  },
  {
    id: "active_queue",
    label: "Active Triage Queue",
    value: "4 cases",
    delta: "-60.0%",
    isPositive: true,
    subtext: "Down from 10 cases this morning",
    sparkline: [14, 11, 10, 8, 6, 4],
  },
  {
    id: "worker_throughput",
    label: "Media Verification Latency",
    value: "1.1 sec",
    delta: "-18.5%",
    isPositive: true,
    subtext: "AWS Rekognition p95 latency",
    sparkline: [2.1, 1.8, 1.5, 1.4, 1.2, 1.1],
  },
];

export function CooView() {
  const [cases, setCases] = useState<ModerationCase[]>(INITIAL_MODERATION_CASES);
  const [resolvedNotice, setResolvedNotice] = useState<string | null>(null);

  const handleAction = (id: string, action: "resolve" | "ban" | "dismiss") => {
    setCases((prev) => prev.filter((c) => c.id !== id));
    setResolvedNotice(`Case ${id} successfully marked as ${action.toUpperCase()}`);
    setTimeout(() => setResolvedNotice(null), 3500);
  };

  return (
    <div className="space-y-8">
      {/* Metrics Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {COO_METRICS.map((metric) => (
          <MetricCard
            key={metric.id}
            item={metric}
            accentClass="ring-amber-500/20 hover:ring-amber-500/40"
          />
        ))}
      </div>

      {resolvedNotice && (
        <div className="flex items-center gap-2 rounded-xl bg-amber-500/10 p-3.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/30">
          <CheckCircle2 className="h-4 w-4" />
          {resolvedNotice}
        </div>
      )}

      {/* Main Operations Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Live Case Queue (2 cols) */}
        <div className="lg:col-span-2 rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10 backdrop-blur-xl">
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div>
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-amber-400" />
                Live Moderation SLA Queue
              </h2>
              <p className="text-xs text-white/50">
                Action pending reports against profiles, confessions, photos, and messages
              </p>
            </div>
            <span className="rounded-full bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-400 ring-1 ring-amber-500/20 font-mono">
              {cases.length} Open Cases
            </span>
          </div>

          <div className="mt-5 space-y-3">
            {cases.length === 0 ? (
              <div className="py-12 text-center text-xs text-white/40">
                All moderation cases have been triaged. SLA target 100% achieved!
              </div>
            ) : (
              cases.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/10 transition hover:bg-white/[0.06]"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-white">
                          {c.id}
                        </span>
                        <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/70">
                          {c.subjectType}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                            c.severity === "critical"
                              ? "bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/30"
                              : "bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/30"
                          }`}
                        >
                          {c.reason}
                        </span>
                        {c.autoHidden && (
                          <span className="flex items-center gap-1 rounded bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-300">
                            <EyeOff className="h-3 w-3" />
                            Auto-Hidden
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-white/80 leading-relaxed font-sans">
                        {c.snippet}
                      </p>
                      <div className="flex items-center gap-3 text-[10px] text-white/40 font-mono">
                        <span>Reported by {c.reportsCount} students</span>
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {c.createdAt}
                        </span>
                        <span>•</span>
                        <span>Target: {c.authorMasked}</span>
                      </div>
                    </div>

                    {/* Quick Action buttons */}
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleAction(c.id, "resolve")}
                        title="Remove Content & Warn"
                        className="flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/25 transition"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Remove & Warn
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAction(c.id, "ban")}
                        title="Instant Ban User"
                        className="flex items-center gap-1.5 rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/25 transition"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Ban
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAction(c.id, "dismiss")}
                        title="Dismiss False Report"
                        className="flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-white/50 ring-1 ring-white/10 hover:bg-white/10 hover:text-white transition"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Worker Health & Operational Pipeline */}
        <div className="space-y-6">
          <div className="rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10 backdrop-blur-xl">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2 pb-4 border-b border-white/10">
              <Server className="h-5 w-5 text-amber-400" />
              Background Worker Status
            </h2>

            <div className="mt-5 space-y-4">
              <div className="rounded-xl bg-white/[0.04] p-3.5 ring-1 ring-white/10 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-white">
                    MEDIA_REKOGNITION_WORKER
                  </div>
                  <div className="text-[10px] text-white/40 font-mono">
                    Pool: 4 workers • 0 failed jobs
                  </div>
                </div>
                <span className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  HEALTHY
                </span>
              </div>

              <div className="rounded-xl bg-white/[0.04] p-3.5 ring-1 ring-white/10 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-white">
                    OUTBOX_NOTIFICATIONS_WORKER
                  </div>
                  <div className="text-[10px] text-white/40 font-mono">
                    Throughput: 142 msgs/min • Lag 0s
                  </div>
                </div>
                <span className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  HEALTHY
                </span>
              </div>

              <div className="rounded-xl bg-white/[0.04] p-3.5 ring-1 ring-white/10 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-white">
                    RAZORPAY_WEBHOOK_INGESTION
                  </div>
                  <div className="text-[10px] text-white/40 font-mono">
                    HMAC SHA256 verified • 100% ack
                  </div>
                </div>
                <span className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  ACTIVE
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
