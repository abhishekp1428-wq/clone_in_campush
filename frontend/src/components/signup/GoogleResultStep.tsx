import { motion, useReducedMotion } from "framer-motion";
import { Check, CloudOff, Loader2, XCircle } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Where the "Continue with Google" flow stands once Google has returned an
 * account. `wrong`: the server says the account isn't one the college manages.
 */
export type GoogleStatus = "verifying" | "verified" | "wrong" | "error";

interface CenterStateProps {
  icon: ReactNode;
  title: string;
  sub?: string;
  children?: ReactNode;
}

function CenterState({ icon, title, sub, children }: CenterStateProps) {
  return (
    <div className="flex h-full flex-1 flex-col items-center justify-center text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-card ring-1 ring-border">
        {icon}
      </div>
      <h1 className="mt-5 font-display text-2xl leading-tight">{title}</h1>
      {sub && (
        <p className="mt-2 max-w-[30ch] text-sm leading-relaxed text-muted-foreground">
          {sub}
        </p>
      )}
      {children}
    </div>
  );
}

interface GoogleResultStepProps {
  status: GoogleStatus;
  /** For `error`: what went wrong, in plain words. */
  message: string | null;
  /** The Google account that was tried, when known. */
  email: string | null;
  /** Back to the form, where Google's button starts a new attempt. */
  onRetry: () => void;
  onAnotherAccount: () => void;
  onUseEmail: () => void;
}

export function GoogleResultStep({
  status,
  message,
  email,
  onRetry,
  onAnotherAccount,
  onUseEmail,
}: GoogleResultStepProps) {
  const reduce = useReducedMotion();

  switch (status) {
    case "verifying":
      return (
        <CenterState
          icon={<Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />}
          title="Verifying your college account…"
          sub="Checking that this account belongs to your campus."
        />
      );

    case "verified":
      return (
        <div className="flex h-full flex-1 flex-col items-center justify-center text-center">
          <motion.div
            initial={reduce ? { opacity: 0 } : { scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 20 }}
            className="relative flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/12"
          >
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{
                delay: reduce ? 0 : 0.15,
                type: "spring",
                stiffness: 300,
                damping: 18,
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-white"
            >
              <Check className="h-5 w-5" strokeWidth={3} />
            </motion.span>
          </motion.div>
          <h1 className="mt-5 font-display text-2xl leading-tight text-emerald-600">
            College verified ✓
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Setting up the last step…
          </p>
        </div>
      );

    case "wrong":
      return (
        <CenterState
          icon={<XCircle className="h-6 w-6 text-destructive" />}
          title="This isn't a college account."
          sub="Campus Crush is currently available to students with a verified college email."
        >
          {email && (
            <p className="mt-4 rounded-xl bg-muted px-3.5 py-2 text-xs text-muted-foreground">
              Signed in as{" "}
              <span className="break-all font-semibold text-foreground">{email}</span>
            </p>
          )}
          <button
            type="button"
            onClick={onAnotherAccount}
            className="mt-5 w-full max-w-xs rounded-full bg-foreground py-3.5 text-sm font-semibold text-background transition hover:brightness-110 tap"
          >
            Try another Google account
          </button>
          <button
            type="button"
            onClick={onUseEmail}
            className="mt-3 text-sm font-medium text-muted-foreground underline underline-offset-2 transition hover:text-foreground"
          >
            Use college email instead
          </button>
        </CenterState>
      );

    case "error":
      return (
        <CenterState
          icon={<CloudOff className="h-6 w-6 text-muted-foreground" />}
          title="Couldn't sign in with Google."
          sub={message ?? "Something interrupted the sign-in. You can try again or use your college email instead."}
        >
          <button
            type="button"
            onClick={onRetry}
            className="mt-6 w-full max-w-xs rounded-full bg-foreground py-3.5 text-sm font-semibold text-background transition hover:brightness-110 tap"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={onUseEmail}
            className="mt-3 text-sm font-medium text-muted-foreground underline underline-offset-2 transition hover:text-foreground"
          >
            Use college email
          </button>
        </CenterState>
      );
  }
}
