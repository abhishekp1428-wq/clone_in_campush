import { Search, Bell, ShieldCheck, RefreshCw } from "lucide-react";
import { type ExecutiveRole, EXECUTIVE_ROLES } from "../data";

interface ExecutiveHeaderProps {
  currentRole: ExecutiveRole;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
}

export function ExecutiveHeader({
  currentRole,
  searchQuery,
  onSearchChange,
  onRefresh,
  isRefreshing,
}: ExecutiveHeaderProps) {
  const roleMeta = EXECUTIVE_ROLES[currentRole];

  return (
    <header className="sticky top-0 z-20 flex h-20 items-center justify-between border-b border-white/10 bg-[#0F0D15]/80 px-8 backdrop-blur-2xl">
      <div className="flex items-center gap-4">
        <div
          className={`h-10 w-2 rounded-full bg-gradient-to-b ${roleMeta.color}`}
        />
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-xl font-bold tracking-tight text-white">
              {roleMeta.title}
            </h1>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white/70 ring-1 ring-white/15">
              {roleMeta.badge}
            </span>
          </div>
          <p className="text-xs text-white/50">{roleMeta.tagline}</p>
        </div>
      </div>

      <div className="flex items-center gap-4">
        {/* Search */}
        <div className="relative w-64">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
          <input
            type="text"
            placeholder="Search students, cases, hashes..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full rounded-xl bg-white/[0.04] py-1.5 pl-9 pr-3 text-xs text-white placeholder-white/30 ring-1 ring-white/10 focus:outline-none focus:ring-rose-500/50"
          />
        </div>

        {/* Refresh button */}
        <button
          type="button"
          onClick={onRefresh}
          title="Refresh Telemetry"
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-white/60 ring-1 ring-white/10 hover:bg-white/10 hover:text-white transition"
        >
          <RefreshCw
            className={`h-4 w-4 ${isRefreshing ? "animate-spin text-rose-400" : ""}`}
          />
        </button>

        {/* Real-time alert indicator */}
        <div className="relative">
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-white/60 ring-1 ring-white/10 hover:bg-white/10 hover:text-white transition"
          >
            <Bell className="h-4 w-4" />
          </button>
          <span className="absolute -right-0.5 -top-0.5 flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
          </span>
        </div>

        {/* Operator Badge */}
        <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.04] px-3 py-1.5 ring-1 ring-white/10">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/30">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="text-left">
            <div className="text-xs font-semibold text-white leading-tight">
              executive@campuscrush.internal
            </div>
            <div className="text-[10px] text-white/40 font-mono leading-tight">
              Session: 28m left
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
