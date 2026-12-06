/**
 * Looking up a student account, and the actions support can take on it.
 *
 * The summary is the server's privacy-safe view (AD5): it carries no profile
 * text, no red flags and no messages. Suspending, banning and restoring, and
 * granting or revoking a paid plan, all require a written reason, which is
 * stored with the action in the audit trail.
 */
import { useEffect, useState } from "react";
import { describeError } from "@/services/api";
import type { AdminPayment, AdminRole, AdminUserSummary, StudentRecord } from "../adminClient";
import { adminService, ROLE_ABILITIES } from "../adminClient";
import {
  Button,
  Failed,
  Field,
  Id,
  inputClass,
  Loading,
  Panel,
  Tag,
} from "../components/Primitives";
import { when } from "../format";
import { InlineError } from "@/components/ui/Feedback";
import { rupees } from "@/lib/money";

type Pending = "suspend" | "ban" | "restore" | "grant" | "revoke" | null;

const PLANS = [
  { id: "crush_weekly", label: "Crush (weekly)", days: 7 },
  { id: "crush_plus_monthly", label: "Crush+ (monthly)", days: 30 },
] as const;

const DEFAULT_PLAN = PLANS[0];

export function Accounts({ role }: { role: AdminRole }) {
  const [userId, setUserId] = useState("");
  const [user, setUser] = useState<AdminUserSummary | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const [problem, setProblem] = useState<string | null>(null);

  const find = async (event: React.FormEvent) => {
    event.preventDefault();
    setState("loading");
    setProblem(null);
    setUser(null);
    try {
      setUser(await adminService.user(userId.trim()));
      setState("idle");
    } catch (error) {
      setProblem(describeError(error));
      setState("failed");
    }
  };

  const refresh = async () => {
    try {
      setUser(await adminService.user(userId.trim()));
    } catch (error) {
      setProblem(describeError(error));
      setState("failed");
    }
  };

  return (
    <div className="space-y-5">
      <Panel title="Find an account" description="By the student's account id.">
        <form onSubmit={find} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[18rem] flex-1">
            <Field label="Account id">
              <input
                value={userId}
                onChange={(event) => setUserId(event.target.value)}
                required
                className={`${inputClass} font-mono text-xs`}
                placeholder="00000000-0000-0000-0000-000000000000"
              />
            </Field>
          </div>
          <Button type="submit" busy={state === "loading"}>
            Look up
          </Button>
        </form>
        {state === "loading" && <Loading label="Reading the account…" />}
        {state === "failed" && problem && (
          <div className="mt-4">
            <Failed message={problem} onRetry={() => void refresh()} />
          </div>
        )}
      </Panel>

      {user && <AccountDetail user={user} role={role} onChanged={refresh} />}
    </div>
  );
}

function AccountDetail({
  user,
  role,
  onChanged,
}: {
  user: AdminUserSummary;
  role: AdminRole;
  onChanged: () => Promise<void>;
}) {
  const [pending, setPending] = useState<Pending>(null);
  const [reason, setReason] = useState("");
  const [planId, setPlanId] = useState<string>(DEFAULT_PLAN.id);
  const [includePaid, setIncludePaid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const abilities = ROLE_ABILITIES[role];

  const run = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending === null) return;
    setBusy(true);
    setRefused(null);
    setDone(null);
    try {
      const because = reason.trim();
      if (pending === "grant") {
        const plan = PLANS.find((option) => option.id === planId) ?? DEFAULT_PLAN;
        await adminService.grantPlan({
          userId: user.userId,
          planId: plan.id,
          days: plan.days,
          reason: because,
        });
      } else if (pending === "revoke") {
        await adminService.revokePlan({ userId: user.userId, reason: because, includePaid });
      } else {
        await adminService.actOnUser(user.userId, { action: pending, reason: because });
      }
      setDone("Done, and recorded in the audit trail.");
      setReason("");
      setPending(null);
      await onChanged();
    } catch (error) {
      setRefused(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const actions: { id: Exclude<Pending, null>; label: string; allowed: boolean }[] = [
    { id: "suspend", label: "Suspend", allowed: abilities.decide },
    { id: "ban", label: "Ban", allowed: abilities.decide },
    { id: "restore", label: "Restore", allowed: abilities.decide },
    // Only an admin may grant or revoke a plan (the server's check, D11).
    { id: "grant", label: "Grant a plan", allowed: abilities.manageAdmins },
    { id: "revoke", label: "Revoke plans", allowed: abilities.manageAdmins },
  ];

  return (
    <Panel title="Account" description="What support needs, and nothing private.">
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        {[
          ["Status", user.status],
          ["Live check", user.humanVerified ? "passed" : "not passed"],
          ["Card check", user.idVerified ? "passed" : "not passed"],
          ["College", user.collegeName ?? "—"],
          ["Joined", when(user.createdAt)],
          ["Reports against", String(user.reportsAgainstCount)],
          ["Address", user.email],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[0.7rem] text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 truncate capitalize">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 flex items-center gap-2">
        <Tag tone={user.status === "active" ? "closed" : "danger"}>{user.status}</Tag>
        <Id value={user.userId} />
      </p>

      {abilities.manageAdmins && user.idVerified && <CardDetails userId={user.userId} />}

      <Payments userId={user.userId} canRefund={abilities.manageAdmins} />

      <div className="mt-5 border-t border-border pt-4">
        <div className="flex flex-wrap gap-1.5">
          {actions.map((option) => (
            <button
              key={option.id}
              type="button"
              disabled={!option.allowed}
              title={option.allowed ? undefined : "Your role cannot do this"}
              onClick={() => {
                setPending(option.id);
                setDone(null);
                setRefused(null);
              }}
              aria-pressed={pending === option.id}
              className={`rounded-xl px-3 py-1.5 text-xs transition ring-1 disabled:opacity-40 ${
                pending === option.id
                  ? "bg-primary text-primary-foreground ring-primary"
                  : "bg-card ring-border hover:bg-background"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {done && (
          <p className="mt-3 rounded-xl bg-emerald-500/10 px-3 py-2 text-sm" role="status">
            {done}
          </p>
        )}

        {pending && (
          <form onSubmit={run} className="mt-4 space-y-3">
            {pending === "grant" && (
              <Field label="Plan">
                <select
                  value={planId}
                  onChange={(event) => setPlanId(event.target.value)}
                  className={inputClass}
                >
                  {PLANS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label} · {option.days} days
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {pending === "revoke" && (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={includePaid}
                  onChange={(event) => setIncludePaid(event.target.checked)}
                  className="mt-1"
                />
                <span>
                  Also end a plan they paid for.
                  <span className="block text-[0.7rem] text-muted-foreground">
                    Without this, only plans an operator granted end. A paid plan is
                    normally ended by refunding it in Razorpay, which ends it by itself.
                  </span>
                </span>
              </label>
            )}
            <Field label="Reason" hint="Stored with the action. At least 3 characters.">
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                required
                minLength={3}
                maxLength={500}
                rows={2}
                className={inputClass}
                placeholder="Why this account, and on whose request."
              />
            </Field>
            {refused && (
              <InlineError title="That was refused." detail={refused} />
            )}
            <div className="flex gap-2">
              <Button
                type="submit"
                busy={busy}
                variant={pending === "ban" || pending === "suspend" ? "danger" : "primary"}
              >
                Confirm
              </Button>
              <Button type="button" variant="quiet" onClick={() => setPending(null)}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
    </Panel>
  );
}

const CARD_FIELDS: readonly [keyof StudentRecord, string][] = [
  ["name", "Name"],
  ["rollNumber", "Roll number"],
  ["fatherName", "Father's name"],
  ["course", "Course"],
  ["branch", "Branch"],
  ["dateOfBirth", "Date of birth"],
  ["mobile", "Mobile"],
  ["fatherMobile", "Father's mobile"],
  ["validUntil", "Valid until"],
];

/**
 * What the student's approved card says. The admin role only (the server
 * refuses everyone else), fetched only when asked for, and every look is
 * written to the audit trail with who looked.
 */
function CardDetails({ userId }: { userId: string }) {
  const [record, setRecord] = useState<StudentRecord | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const [problem, setProblem] = useState<string | null>(null);

  const show = async () => {
    setState("loading");
    setProblem(null);
    try {
      setRecord(await adminService.studentRecord(userId));
      setState("idle");
    } catch (error) {
      setProblem(describeError(error));
      setState("failed");
    }
  };

  return (
    <div className="mt-5 border-t border-border pt-4">
      <p className="text-xs font-semibold">College card</p>
      {record ? (
        <dl className="mt-2 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          {[
            ["Card", record.kind === "college_id" ? "College ID" : "Library card"] as const,
            ...CARD_FIELDS.map(([key, label]) => [label, String(record[key] ?? "—")] as const),
            ["Birth date from", record.dateOfBirthFromCard ? "the card" : "typed by them"] as const,
            ["Checked", when(record.verifiedAt)] as const,
          ].map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[0.7rem] text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 break-words">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="mt-2">
          <p className="text-xs text-muted-foreground">
            Private: shown only to the owner, and each look is recorded.
          </p>
          <Button
            type="button"
            className="mt-2"
            disabled={state === "loading"}
            onClick={() => void show()}
          >
            {state === "loading" ? "Loading…" : "Show card details"}
          </Button>
        </div>
      )}
      {problem && <InlineError title="Couldn't show them." detail={problem} className="mt-2" />}
    </div>
  );
}

const PAYMENT_STATE: Readonly<Record<AdminPayment["state"], string>> = {
  paid: "paid",
  refunded: "refunded",
  pending: "waiting",
  failed: "failed",
  expired: "not paid",
};

/**
 * The student's payments, and the owner's Refund. Every operator sees them (to
 * answer "I paid and nothing happened"); only the admin role refunds, in full,
 * with a reason that goes into the audit trail. A refund ends the plan, or takes
 * back the swaps still unspent, as soon as Razorpay accepts it.
 */
function Payments({ userId, canRefund }: { userId: string; canRefund: boolean }) {
  const [payments, setPayments] = useState<AdminPayment[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [refunding, setRefunding] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    adminService
      .payments(userId)
      .then((found) => {
        if (alive) setPayments(found);
      })
      .catch((error: unknown) => {
        if (alive) setProblem(describeError(error));
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  const refund = async (event: React.FormEvent) => {
    event.preventDefault();
    if (refunding === null) return;
    setBusy(true);
    setRefused(null);
    try {
      setPayments(await adminService.refund(refunding, reason.trim()));
      setRefunding(null);
      setReason("");
    } catch (error) {
      setRefused(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-5 border-t border-border pt-4">
      <p className="text-xs font-semibold">Payments</p>
      {problem ? (
        <InlineError title="Couldn't load payments." detail={problem} className="mt-2" />
      ) : payments === null ? (
        <p className="mt-2 text-xs text-muted-foreground">Loading…</p>
      ) : payments.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">No payments.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border text-sm">
          {payments.map((payment) => (
            <li key={`${payment.orderId}-${payment.paymentId ?? ""}`} className="py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium">
                  {payment.name} · {rupees(payment.amount)}
                </span>
                <Tag tone={payment.state === "paid" ? "closed" : "danger"}>
                  {PAYMENT_STATE[payment.state]}
                </Tag>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {when(payment.paidAt ?? payment.createdAt)}
                {payment.paymentId ? ` · ${payment.paymentId}` : ""}
              </p>
              {payment.refund && (
                <p className="mt-0.5 text-xs">
                  Refund {payment.refund.status}
                  {payment.refundReason ? ` (${payment.refundReason.replaceAll("_", " ")})` : ""}
                  {payment.refundNote ? `: ${payment.refundNote}` : ""}
                  {payment.refundError ? ` · error ${payment.refundError}` : ""}
                </p>
              )}
              {canRefund && payment.state === "paid" && refunding !== payment.orderId && (
                <button
                  type="button"
                  onClick={() => {
                    setRefunding(payment.orderId);
                    setRefused(null);
                  }}
                  className="mt-1.5 rounded-xl px-3 py-1.5 text-xs ring-1 ring-border hover:bg-background"
                >
                  Refund {rupees(payment.amount)}
                </button>
              )}
              {refunding === payment.orderId && (
                <form onSubmit={(event) => void refund(event)} className="mt-2 space-y-2">
                  <Field label="Why (kept in the audit trail)">
                    <input
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      maxLength={200}
                      required
                      minLength={3}
                      className={inputClass}
                    />
                  </Field>
                  <p className="text-xs text-muted-foreground">
                    Refunds the full {rupees(payment.amount)} and ends what it bought now.
                  </p>
                  <div className="flex gap-2">
                    <Button type="submit" variant="danger" busy={busy} disabled={reason.trim().length < 3}>
                      Refund in full
                    </Button>
                    <Button type="button" variant="quiet" onClick={() => setRefunding(null)}>
                      Cancel
                    </Button>
                  </div>
                  {refused && <InlineError title="Not refunded." detail={refused} />}
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
