import { MetricCard } from "../components/MetricCard";
import {
  type MetricItem,
  INITIAL_TRANSACTIONS,
} from "../data";
import { CreditCard, IndianRupee, ArrowDownUp, ShieldCheck, Download } from "lucide-react";

const CFO_METRICS: MetricItem[] = [
  {
    id: "mrr_revenue",
    label: "Monthly Recurring Revenue",
    value: "₹4,82,600",
    delta: "+34.5%",
    isPositive: true,
    subtext: "Net of refunds & processing fees",
    sparkline: [240000, 290000, 340000, 395000, 440000, 482600],
  },
  {
    id: "active_subscribers",
    label: "Active Paid Subscribers",
    value: "3,890",
    delta: "+22.4%",
    isPositive: true,
    subtext: "18.7% of total verified student base",
    sparkline: [2100, 2500, 2800, 3200, 3550, 3890],
  },
  {
    id: "checkout_success_rate",
    label: "Payment Success Rate",
    value: "96.8%",
    delta: "+1.2%",
    isPositive: true,
    subtext: "Razorpay Standard Checkout v1",
    sparkline: [93.2, 94.5, 95.1, 95.8, 96.2, 96.8],
  },
  {
    id: "refund_rate",
    label: "Dispute / Refund Rate",
    value: "0.14%",
    delta: "-0.05%",
    isPositive: true,
    subtext: "Well below the 1.0% threshold",
    sparkline: [0.35, 0.28, 0.22, 0.19, 0.16, 0.14],
  },
];

export function CfoView() {
  return (
    <div className="space-y-8">
      {/* Top Row: Financial KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CFO_METRICS.map((metric) => (
          <MetricCard
            key={metric.id}
            item={metric}
            accentClass="ring-emerald-500/20 hover:ring-emerald-500/40"
          />
        ))}
      </div>

      {/* Main Grid: Revenue Breakdown & Razorpay Webhook Stream */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Razorpay Transaction Stream (2 cols) */}
        <div className="lg:col-span-2 rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10 backdrop-blur-xl">
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div>
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-emerald-400" />
                Live Razorpay Telemetry & Orders
              </h2>
              <p className="text-xs text-white/50">
                Verified payment webhook events captured with SHA-256 signatures
              </p>
            </div>
            <button
              type="button"
              className="flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-xs text-white/70 ring-1 ring-white/10 hover:bg-white/10 hover:text-white transition"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase font-mono tracking-wider text-white/40">
                  <th className="pb-3 font-semibold">Payment ID</th>
                  <th className="pb-3 font-semibold">Plan</th>
                  <th className="pb-3 font-semibold">Campus</th>
                  <th className="pb-3 font-semibold">Method</th>
                  <th className="pb-3 font-semibold">Amount</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono">
                {INITIAL_TRANSACTIONS.map((tx) => (
                  <tr key={tx.id} className="hover:bg-white/[0.02] transition">
                    <td className="py-3 font-bold text-white">{tx.id}</td>
                    <td className="py-3 font-sans text-white/80">{tx.plan}</td>
                    <td className="py-3 font-sans text-white/70">{tx.campus}</td>
                    <td className="py-3 text-white/60">{tx.method}</td>
                    <td className="py-3 font-bold text-emerald-400">{tx.amount}</td>
                    <td className="py-3">
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400 ring-1 ring-emerald-500/20">
                        <ShieldCheck className="h-3 w-3" />
                        {tx.status}
                      </span>
                    </td>
                    <td className="py-3 text-[10px] text-white/40">{tx.timestamp}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Plan Tier Distribution */}
        <div className="space-y-6">
          <div className="rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10 backdrop-blur-xl">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2 pb-4 border-b border-white/10">
              <IndianRupee className="h-5 w-5 text-emerald-400" />
              Subscription Tier Split
            </h2>

            <div className="mt-5 space-y-4">
              <div className="rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/10">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">Campus Crush Pro (₹99/mo)</span>
                  <span className="font-mono font-bold text-emerald-400">62.8%</span>
                </div>
                <div className="mt-1 text-[10px] text-white/40 font-mono">
                  2,442 recurring active subscriptions
                </div>
                <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: "62.8%" }} />
                </div>
              </div>

              <div className="rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/10">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">Weekly Plus Pack (₹29/wk)</span>
                  <span className="font-mono font-bold text-teal-400">37.2%</span>
                </div>
                <div className="mt-1 text-[10px] text-white/40 font-mono">
                  1,448 recurring active subscriptions
                </div>
                <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-teal-400" style={{ width: "37.2%" }} />
                </div>
              </div>
            </div>

            <div className="mt-6 rounded-xl bg-emerald-500/10 p-3.5 ring-1 ring-emerald-500/20 text-xs text-emerald-300">
              <div className="flex items-center gap-2 font-semibold">
                <ArrowDownUp className="h-4 w-4" />
                Razorpay Webhook Secret Active
              </div>
              <p className="mt-1 text-[11px] text-white/70">
                Key ID: <span className="font-mono text-white">rzp_live_TnjRzyRsoQJdsN</span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
