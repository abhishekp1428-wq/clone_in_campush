import {
  TrendingUp,
  ShieldAlert,
  CreditCard,
  Target,
  Lock,
  Sliders,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import { Link } from "react-router-dom";
import { LogoMark } from "@/components/brand/Logo";
import { type ExecutiveRole, EXECUTIVE_ROLES } from "../data";

interface ExecutiveNavProps {
  currentRole: ExecutiveRole;
  onSelectRole: (role: ExecutiveRole) => void;
}

const ROLE_ICONS: Record<ExecutiveRole, React.ComponentType<{ className?: string }>> = {
  ceo: TrendingUp,
  coo: ShieldAlert,
  cfo: CreditCard,
  cmo: Target,
  ciso: Lock,
  admin: Sliders,
};

export function ExecutiveNav({ currentRole, onSelectRole }: ExecutiveNavProps) {
  return (
    <aside className="w-72 shrink-0 border-r border-white/10 bg-[#0F0D15]/80 p-5 flex flex-col justify-between backdrop-blur-2xl">
      <div>
        {/* Brand identity */}
        <div className="flex items-center gap-3 px-2 py-1">
          <LogoMark className="h-9 w-9 drop-shadow-[0_0_12px_rgba(244,63,94,0.4)]" />
          <div>
            <div className="flex items-center gap-1.5 font-display text-lg font-bold tracking-tight text-white">
              Campus <span className="italic text-rose-500">Crush</span>
            </div>
            <div className="text-[10px] uppercase font-mono tracking-widest text-white/40">
              Executive Station
            </div>
          </div>
        </div>

        {/* Status Pill */}
        <div className="mt-5 rounded-xl bg-white/[0.03] p-2.5 ring-1 ring-white/10 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
            <span className="text-white/70 font-mono text-[11px]">System Online</span>
          </div>
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-white/50">
            v2.4-PROD
          </span>
        </div>

        {/* Roles Navigation */}
        <div className="mt-6">
          <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-white/40 font-mono">
            Executive Roles
          </div>

          <div className="mt-2.5 space-y-1">
            {(Object.keys(EXECUTIVE_ROLES) as ExecutiveRole[]).map((roleKey) => {
              const meta = EXECUTIVE_ROLES[roleKey];
              const Icon = ROLE_ICONS[roleKey];
              const isActive = currentRole === roleKey;

              return (
                <button
                  key={roleKey}
                  type="button"
                  onClick={() => onSelectRole(roleKey)}
                  className={`w-full group flex items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-medium transition duration-150 ${
                    isActive
                      ? "bg-white/10 text-white shadow-sm ring-1 ring-white/20"
                      : "text-white/60 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                        isActive
                          ? `bg-gradient-to-br ${meta.color} text-white shadow-sm`
                          : "bg-white/5 text-white/40 group-hover:text-white"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="font-semibold">{meta.id.toUpperCase()}</div>
                      <div className="text-[10px] text-white/40 leading-none">
                        {meta.badge}
                      </div>
                    </div>
                  </div>
                  <ChevronRight
                    className={`h-3.5 w-3.5 transition duration-150 ${
                      isActive ? "text-white opacity-100" : "text-white/20 opacity-0 group-hover:opacity-100"
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer controls & student app shortcut */}
      <div className="border-t border-white/10 pt-4">
        <Link
          to="/"
          className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2 text-xs text-white/60 ring-1 ring-white/10 hover:bg-white/10 hover:text-white transition"
        >
          <span className="flex items-center gap-2">
            <ExternalLink className="h-3.5 w-3.5" />
            Switch to Public Landing
          </span>
          <span className="text-[10px] text-white/40 font-mono">/</span>
        </Link>

        <div className="mt-3 flex items-center justify-between px-2 text-[10px] text-white/40 font-mono">
          <span>Campus Crush 2026</span>
          <span>Zero-Trust RBAC</span>
        </div>
      </div>
    </aside>
  );
}
