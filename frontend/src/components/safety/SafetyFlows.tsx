import { motion } from "framer-motion";
import { ChevronRight, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { ReportReason } from "@/services";
import { describeError } from "@/services/api";

const REPORT_REASONS: readonly { reason: ReportReason; label: string }[] = [
  { reason: "fake_or_spam", label: "Fake profile or spam" },
  { reason: "inappropriate", label: "Inappropriate photos or messages" },
  { reason: "harassment", label: "Harassment or threats" },
  { reason: "not_a_student", label: "Not a student here" },
  { reason: "other", label: "Something else" },
];

/** Longest optional report detail, in characters. */
const DETAIL_LIMIT = 300;

type ReportStep = "reason" | "detail" | "sent";

interface ReportFlowProps {
  name: string;
  /** Sends the report to the server (Campus Crush's moderators see it). */
  onSubmit: (reason: ReportReason, detail: string) => Promise<void>;
  /** Offered after the report is sent. */
  onBlock?: () => void;
  onDone: () => void;
}

/** Report: choose a reason → add detail (optional) → sent → confirmation. */
export function ReportFlow({ name, onSubmit, onBlock, onDone }: ReportFlowProps) {
  const [step, setStep] = useState<ReportStep>("reason");
  const [choice, setChoice] = useState<(typeof REPORT_REASONS)[number] | null>(null);
  const [detail, setDetail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const send = async () => {
    if (!choice || sending) return;
    setSending(true);
    setError("");
    try {
      await onSubmit(choice.reason, detail);
      setStep("sent");
    } catch (caught) {
      setError(`Your report didn't send. ${describeError(caught)}`);
    } finally {
      setSending(false);
    }
  };

  return (
    <motion.div
      key={step}
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.2 }}
    >
      {step === "reason" && (
        <>
          <p className="text-sm text-muted-foreground">
            What's going on with {name}? {name} won't know you reported them.
          </p>
          <ul className="mt-4 space-y-2">
            {REPORT_REASONS.map((option) => (
              <li key={option.reason}>
                <button
                  type="button"
                  onClick={() => {
                    setChoice(option);
                    setStep("detail");
                  }}
                  className="flex min-h-12 w-full items-center justify-between rounded-2xl bg-card px-4 text-left text-sm font-medium ring-1 ring-border transition hover:ring-foreground/25"
                >
                  {option.label}
                  <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {step === "detail" && (
        <>
          <p className="text-sm font-semibold">{choice?.label}</p>
          <label className="mt-3 block text-sm text-muted-foreground" htmlFor="report-detail">
            Anything else we should know? (optional)
          </label>
          <textarea
            id="report-detail"
            value={detail}
            onChange={(event) => setDetail(event.target.value.slice(0, DETAIL_LIMIT))}
            rows={4}
            className="mt-2 w-full resize-none rounded-2xl border border-border bg-card px-4 py-3 text-base outline-none focus:border-foreground/40"
          />
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => setStep("reason")}
              className="min-h-12 rounded-full px-5 text-sm font-semibold ring-1 ring-border transition hover:bg-muted"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending}
              aria-busy={sending}
              className="min-h-12 flex-1 rounded-full bg-foreground text-sm font-semibold text-background tap disabled:opacity-60"
            >
              {sending ? "Sending…" : "Send report"}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-xs font-medium text-destructive">
              {error}
            </p>
          )}
        </>
      )}
      {step === "sent" && (
        <div className="text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600">
            <ShieldCheck className="h-6 w-6" aria-hidden />
          </span>
          <p className="mt-3 font-display text-xl">Thanks for telling us.</p>
          <p className="mx-auto mt-1.5 max-w-xs text-sm text-muted-foreground">
            Our team will look into it. You won't see {name} in Discover again.
          </p>
          <div className="mt-5 flex flex-col gap-2">
            {onBlock && (
              <button
                type="button"
                onClick={onBlock}
                className="min-h-12 rounded-full text-sm font-semibold text-rose-600 ring-1 ring-rose-200 transition hover:bg-rose-50"
              >
                Also block {name}
              </button>
            )}
            <button
              type="button"
              onClick={onDone}
              className="min-h-12 rounded-full bg-foreground text-sm font-semibold text-background tap"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
}

interface ConfirmProps {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  destructive?: boolean;
}

/** A clear two-choice confirmation; the destructive option is never the primary colour. */
export function Confirm({
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  destructive = true,
}: ConfirmProps) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.2 }}
      role="alertdialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-body"
    >
      <p id="confirm-title" className="font-display text-xl leading-tight">
        {title}
      </p>
      <p id="confirm-body" className="mt-2 text-sm text-muted-foreground">
        {body}
      </p>
      <div className="mt-5 flex flex-col gap-2">
        <button
          type="button"
          onClick={onConfirm}
          className={cn(
            "min-h-12 rounded-full text-sm font-semibold transition",
            destructive
              ? "bg-rose-600 text-white hover:bg-rose-700"
              : "bg-foreground text-background",
          )}
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-12 rounded-full text-sm font-semibold ring-1 ring-border transition hover:bg-muted"
        >
          {cancelLabel}
        </button>
      </div>
    </motion.div>
  );
}
