import { useState } from "react";
import { Sliders, Search, UserX, CheckCircle, Gift, AlertTriangle } from "lucide-react";

interface ManagedUser {
  id: string;
  email: string;
  campus: string;
  status: "active" | "suspended" | "banned";
  plan: string;
  humanVerified: boolean;
  reportsCount: number;
}

const INITIAL_USERS: ManagedUser[] = [
  {
    id: "usr_99184",
    email: "rohit.sharma@iitb.ac.in",
    campus: "IIT Bombay",
    status: "active",
    plan: "Campus Crush Pro",
    humanVerified: true,
    reportsCount: 0,
  },
  {
    id: "usr_99185",
    email: "priya.n@pilani.bits-pilani.ac.in",
    campus: "BITS Pilani",
    status: "active",
    plan: "Weekly Plus Pack",
    humanVerified: true,
    reportsCount: 1,
  },
  {
    id: "usr_99186",
    email: "troll_account@du.ac.in",
    campus: "Delhi University",
    status: "suspended",
    plan: "Free",
    humanVerified: false,
    reportsCount: 5,
  },
  {
    id: "usr_99187",
    email: "spammer.bot@nitt.edu",
    campus: "NIT Trichy",
    status: "banned",
    plan: "Free",
    humanVerified: false,
    reportsCount: 8,
  },
];

export function AdminView() {
  const [users, setUsers] = useState<ManagedUser[]>(INITIAL_USERS);
  const [filterText, setFilterText] = useState("");
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const handleStatusChange = (userId: string, newStatus: "active" | "suspended" | "banned") => {
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, status: newStatus } : u))
    );
    setActionNotice(`User ${userId} status transitioned to ${newStatus.toUpperCase()}`);
    setTimeout(() => setActionNotice(null), 3500);
  };

  const handleGrantPlan = (userId: string) => {
    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId ? { ...u, plan: "Campus Crush Pro (Granted)" } : u
      )
    );
    setActionNotice(`Compensatory 30-Day Pro plan granted to user ${userId}`);
    setTimeout(() => setActionNotice(null), 3500);
  };

  const filtered = users.filter(
    (u) =>
      u.email.toLowerCase().includes(filterText.toLowerCase()) ||
      u.id.toLowerCase().includes(filterText.toLowerCase()) ||
      u.campus.toLowerCase().includes(filterText.toLowerCase())
  );

  return (
    <div className="space-y-8">
      {actionNotice && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-500/10 p-3.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/30">
          <CheckCircle className="h-4 w-4" />
          {actionNotice}
        </div>
      )}

      {/* User Governance & Entitlements Portal */}
      <div className="rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10 backdrop-blur-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Sliders className="h-5 w-5 text-rose-500" />
              Institutional User Directory & Sanctions
            </h2>
            <p className="text-xs text-white/50">
              Direct administrative overrides: suspend accounts, enforce bans, or grant entitlements
            </p>
          </div>

          <div className="relative w-72">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
            <input
              type="text"
              placeholder="Search user ID, email, college..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              className="w-full rounded-xl bg-white/[0.04] py-1.5 pl-9 pr-3 text-xs text-white placeholder-white/30 ring-1 ring-white/10 focus:outline-none focus:ring-rose-500/50"
            />
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[10px] uppercase font-mono tracking-wider text-white/40">
                <th className="pb-3 font-semibold">User ID</th>
                <th className="pb-3 font-semibold">Campus Email</th>
                <th className="pb-3 font-semibold">Campus</th>
                <th className="pb-3 font-semibold">Status</th>
                <th className="pb-3 font-semibold">Plan</th>
                <th className="pb-3 font-semibold">Reports</th>
                <th className="pb-3 font-semibold">Sanctions & Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 font-mono">
              {filtered.map((u) => (
                <tr key={u.id} className="hover:bg-white/[0.02] transition">
                  <td className="py-3 font-bold text-white">{u.id}</td>
                  <td className="py-3 font-sans text-white/80">{u.email}</td>
                  <td className="py-3 font-sans text-white/70">{u.campus}</td>
                  <td className="py-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        u.status === "active"
                          ? "bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30"
                          : u.status === "suspended"
                          ? "bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30"
                          : "bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/30"
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td className="py-3 font-sans text-white/70">{u.plan}</td>
                  <td className="py-3">
                    <span
                      className={`font-bold ${
                        u.reportsCount > 0 ? "text-rose-400" : "text-white/40"
                      }`}
                    >
                      {u.reportsCount}
                    </span>
                  </td>
                  <td className="py-3 font-sans">
                    <div className="flex items-center gap-2">
                      {u.status !== "active" ? (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(u.id, "active")}
                          className="flex items-center gap-1 rounded bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/25 transition"
                        >
                          <CheckCircle className="h-3 w-3" />
                          Restore
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(u.id, "suspended")}
                          className="flex items-center gap-1 rounded bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/25 transition"
                        >
                          <UserX className="h-3 w-3" />
                          Suspend
                        </button>
                      )}

                      {u.status !== "banned" && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(u.id, "banned")}
                          className="flex items-center gap-1 rounded bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/25 transition"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          Ban
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleGrantPlan(u.id)}
                        title="Grant Free 30-Day Pro Pass"
                        className="flex items-center gap-1 rounded bg-white/5 px-2 py-1 text-[11px] text-white/60 ring-1 ring-white/10 hover:bg-white/10 hover:text-white transition"
                      >
                        <Gift className="h-3 w-3 text-rose-400" />
                        Grant Pro
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
