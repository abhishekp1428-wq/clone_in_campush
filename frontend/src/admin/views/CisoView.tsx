import { useState } from "react";
import { MetricCard } from "../components/MetricCard";
import {
  type MetricItem,
  type SecurityEvent,
  INITIAL_SECURITY_EVENTS,
} from "../data";
import { Lock, ShieldAlert, KeyRound, AlertOctagon, CheckCircle2 } from "lucide-react";

const CISO_METRICS: MetricItem[] = [
  {
    id: "decryption_audits",
    label: "Field Decryption Audits",
    value: "14",
    delta: "+2",
    isPositive: false,
    subtext: "Encrypted fields accessed with warrant/audit",
    sparkline: [4, 6, 8, 9, 12, 14],
  },
  {
    id: "liveness_spoofs_blocked",
    label: "Liveness Spoof Rejections",
    value: "38",
    delta: "-12.4%",
    isPositive: true,
    subtext: "Screen replays & printed photo attacks",
    sparkline: [58, 52, 47, 44, 40, 38],
  },
  {
    id: "auth_anomalies",
    label: "Brute Force IP Blocks",
    value: "119",
    delta: "-28.0%",
    isPositive: true,
    subtext: "Redis sliding window rate-limiter triggers",
    sparkline: [210, 185, 160, 144, 130, 119],
  },
  {
    id: "session_integrity",
    label: "Session Integrity Score",
    value: "99.98%",
    delta: "+0.01%",
    isPositive: true,
    subtext: "Zero hijacked or unverified tokens",
    sparkline: [99.92, 99.94, 99.95, 99.96, 99.97, 99.98],
  },
];

export function CisoView() {
  const [events, setEvents] = useState<SecurityEvent[]>(INITIAL_SECURITY_EVENTS);
  const [purgeNotice, setPurgeNotice] = useState<string | null>(null);

  const handleEmergencyPurge = () => {
    const newEvent: SecurityEvent = {
      id: `sec_${Math.floor(Math.random() * 9000 + 1000)}`,
      action: "GLOBAL_STALE_SESSION_PURGE",
      actor: "ciso_ops@campuscrush.internal",
      ip: "10.0.4.1",
      target: "redis_sessions_store",
      status: "success",
      timestamp: "Just now",
      details: "Purged 42 expired sessions older than 30m idle TTL.",
    };
    setEvents([newEvent, ...events]);
    setPurgeNotice("Emergency session purge executed. 42 idle tokens invalidated across cluster.");
    setTimeout(() => setPurgeNotice(null), 4000);
  };

  return (
    <div className="space-y-8">
      {/* Top Row: Security KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CISO_METRICS.map((metric) => (
          <MetricCard
            key={metric.id}
            item={metric}
            accentClass="ring-cyan-500/20 hover:ring-cyan-500/40"
          />
        ))}
      </div>

      {purgeNotice && (
        <div className="flex items-center gap-2 rounded-xl bg-cyan-500/10 p-3.5 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/30">
          <CheckCircle2 className="h-4 w-4" />
          {purgeNotice}
        </div>
      )}

      {/* Main Grid: Cryptographic & Live Audit Stream */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Real-time Audit Stream (2 cols) */}
        <div className="lg:col-span-2 rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10 backdrop-blur-xl">
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div>
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Lock className="h-5 w-5 text-cyan-400" />
                Zero-Trust Real-time Audit Log Stream
              </h2>
              <p className="text-xs text-white/50">
                Immutable record of cryptographic operations, admin actions, and anomalous auth events
              </p>
            </div>
            <span className="rounded-full bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/20 font-mono">
              Live SSE Sync
            </span>
          </div>

          <div className="mt-5 space-y-3">
            {events.map((evt) => (
              <div
                key={evt.id}
                className="rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/10 transition hover:bg-white/[0.06]"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-white">
                        {evt.id}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider ${
                          evt.status === "blocked"
                            ? "bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/30"
                            : evt.status === "warning"
                            ? "bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/30"
                            : "bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/30"
                        }`}
                      >
                        {evt.action}
                      </span>
                      <span className="text-[10px] text-white/40 font-mono">
                        Target: {evt.target}
                      </span>
                    </div>
                    <p className="text-xs text-white/70 font-sans">{evt.details}</p>
                    <div className="flex items-center gap-3 text-[10px] text-white/40 font-mono">
                      <span>Actor: {evt.actor}</span>
                      <span>•</span>
                      <span>Origin IP: {evt.ip}</span>
                      <span>•</span>
                      <span>{evt.timestamp}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CISO Security Controls */}
        <div className="space-y-6">
          <div className="rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10 backdrop-blur-xl">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2 pb-4 border-b border-white/10">
              <KeyRound className="h-5 w-5 text-cyan-400" />
              Cryptographic Enclaves
            </h2>

            <div className="mt-5 space-y-4 text-xs font-mono">
              <div className="rounded-xl bg-white/[0.04] p-3.5 ring-1 ring-white/10">
                <div className="flex items-center justify-between text-white font-semibold">
                  <span>AES-256-GCM Field Keys</span>
                  <span className="text-emerald-400 font-bold">Active (v3)</span>
                </div>
                <div className="mt-1 text-[10px] text-white/40">
                  Rotated 4 days ago • Zero plaintext leaks
                </div>
              </div>

              <div className="rounded-xl bg-white/[0.04] p-3.5 ring-1 ring-white/10">
                <div className="flex items-center justify-between text-white font-semibold">
                  <span>Razorpay HMAC Webhook Key</span>
                  <span className="text-emerald-400 font-bold">Verified</span>
                </div>
                <div className="mt-1 text-[10px] text-white/40">
                  Constant-time comparison • Timing safe
                </div>
              </div>
            </div>

            <div className="mt-6 border-t border-white/10 pt-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-rose-400">
                <AlertOctagon className="h-4 w-4" />
                Emergency Operations
              </div>
              <p className="mt-1 text-[11px] text-white/50">
                Immediately terminate all active admin sessions older than 30m idle timeout.
              </p>
              <button
                type="button"
                onClick={handleEmergencyPurge}
                className="mt-3 w-full rounded-xl bg-rose-500/15 py-2.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/25 transition flex items-center justify-center gap-2"
              >
                <ShieldAlert className="h-4 w-4" />
                Execute Emergency Session Purge
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
