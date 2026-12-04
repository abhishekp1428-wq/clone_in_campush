import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, Loader2, PencilLine } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { useToast } from "@/components/ui/use-toast";
import { OTP_CODE_LENGTH } from "@/config/signup";
import { useTimeouts } from "@/hooks/useTimeouts";
import { formatCountdown } from "@/lib/date";
import { EASE_OUT_QUINT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { otpService, type OtpChallenge, type SignInResult } from "@/services";
import { describeError, isApiError } from "@/services/api";
import { InlineError } from "@/components/ui/Feedback";

/**
 * `wrong`: that code isn't it (more tries left). `expired`: ask for a new code.
 * `locked`: too many wrong codes, a fresh code is needed. `failed`: the check
 * itself didn't happen (offline, rate limited…); the same code can be retried.
 * `refused`: the code was right and the account still can't be signed in to —
 * suspended, closed. Retyping it will never help, so the screen stops asking.
 */
type OtpStatus =
  | "idle"
  | "verifying"
  | "success"
  | "wrong"
  | "expired"
  | "locked"
  | "failed"
  | "refused";

const LAST_INDEX = OTP_CODE_LENGTH - 1;
const FIRST_FOCUS_DELAY_MS = 500;
const SUCCESS_HOLD_MS = 900;
const EXPIRY_CHECK_MS = 1000;

const emptyDigits = () => Array<string>(OTP_CODE_LENGTH).fill("");
const secondsUntil = (at: number) => Math.max(0, Math.ceil((at - Date.now()) / 1000));

interface OtpStepProps {
  /** The code the server just emailed. */
  challenge: OtpChallenge;
  /** The code was right: the server has signed the student in. */
  onVerified: (result: SignInResult) => void;
  onChangeEmail: () => void;
}

export function OtpStep({ challenge: initialChallenge, onVerified, onChangeEmail }: OtpStepProps) {
  const reduce = useReducedMotion();
  const { toast } = useToast();
  const later = useTimeouts();
  const [challenge, setChallenge] = useState(initialChallenge);
  const [digits, setDigits] = useState(emptyDigits);
  const [status, setStatus] = useState<OtpStatus>("idle");
  /** The line under a problem ("4 attempts left.", "You seem to be offline…"). */
  const [note, setNote] = useState("");
  const [cooldown, setCooldown] = useState(() => secondsUntil(initialChallenge.resendAvailableAt));
  const [resending, setResending] = useState(false);
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const mounted = useRef(true);
  const email = challenge.email;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const focusCell = (index: number) => inputsRef.current[index]?.focus();

  // Focus the first cell once the step transition settles.
  useEffect(() => {
    later(() => inputsRef.current[0]?.focus(), FIRST_FOCUS_DELAY_MS);
  }, [later]);

  // Resend cooldown tick.
  useEffect(() => {
    if (cooldown === 0) return;
    const id = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  // Code expiry (the server enforces it too; this keeps the screen honest).
  useEffect(() => {
    if (status === "success" || status === "expired" || status === "locked") return;
    if (status === "refused") return;
    const id = window.setInterval(() => {
      if (Date.now() >= challenge.expiresAt) {
        setStatus("expired");
        setDigits(emptyDigits());
      }
    }, EXPIRY_CHECK_MS);
    return () => window.clearInterval(id);
  }, [challenge.expiresAt, status]);

  const locked =
    status === "verifying" ||
    status === "expired" ||
    status === "locked" ||
    status === "success" ||
    status === "refused";

  const clearForRetry = () => {
    setDigits(emptyDigits());
    later(() => focusCell(0), 140);
  };

  const submit = async (code: string) => {
    setStatus("verifying");
    try {
      const result = await otpService.verify(challenge.challengeId, code);
      if (!mounted.current) return;
      setStatus("success");
      later(() => onVerified(result), SUCCESS_HOLD_MS);
    } catch (error) {
      if (!mounted.current) return;
      const errorCode = isApiError(error) ? error.code : "";
      if (errorCode === "code_invalid" || errorCode === "validation_failed") {
        setStatus("wrong");
        setNote(isApiError(error) && error.detail ? error.detail : "Check the code in your email and try again.");
        clearForRetry();
      } else if (errorCode === "code_expired") {
        setStatus("expired");
        setDigits(emptyDigits());
      } else if (errorCode === "code_attempts_exhausted") {
        setStatus("locked");
        setDigits(emptyDigits());
        setCooldown(0);
      } else if (isApiError(error) && error.status === 403) {
        // The code was accepted and the account was still refused. Saying "we
        // couldn't check that code" here sends a student back to their inbox
        // for a code that was never the problem.
        setStatus("refused");
        setNote(describeError(error));
        setDigits(emptyDigits());
      } else {
        setStatus("failed");
        setNote(describeError(error));
        clearForRetry();
      }
    }
  };

  // Typing, autofill and multi-digit input all land here; extra digits spill
  // into the following cells.
  const handleChange = (index: number, raw: string) => {
    if (locked) return;
    const clean = raw.replace(/\D/g, "");
    if (status === "wrong" || status === "failed") setStatus("idle");
    if (!clean) {
      setDigits((d) => d.map((x, j) => (j === index ? "" : x)));
      return;
    }
    const next = [...digits];
    const chars = clean.slice(0, OTP_CODE_LENGTH - index).split("");
    chars.forEach((char, k) => {
      next[index + k] = char;
    });
    setDigits(next);
    focusCell(Math.min(index + chars.length, LAST_INDEX));
    if (next.every(Boolean)) void submit(next.join(""));
  };

  const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !digits[index]) {
      event.preventDefault();
      const previous = Math.max(0, index - 1);
      setDigits((d) => d.map((x, j) => (j === previous ? "" : x)));
      focusCell(previous);
      if (status === "wrong" || status === "failed") setStatus("idle");
    }
    if (event.key === "ArrowLeft") focusCell(Math.max(0, index - 1));
    if (event.key === "ArrowRight") focusCell(Math.min(LAST_INDEX, index + 1));
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    if (locked) return;
    const text = event.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, OTP_CODE_LENGTH);
    if (!text) return;
    const next = emptyDigits();
    text.split("").forEach((char, k) => {
      next[k] = char;
    });
    setDigits(next);
    focusCell(Math.min(text.length, LAST_INDEX));
    if (next.every(Boolean)) void submit(next.join(""));
  };

  // A locked challenge can't be resent: a fresh one is started for the same address.
  const resend = async () => {
    if (cooldown > 0 || resending) return;
    setResending(true);
    try {
      const next =
        status === "locked"
          ? await otpService.start(email)
          : await otpService.resend(challenge.challengeId);
      if (!mounted.current) return;
      setChallenge(next);
      setCooldown(secondsUntil(next.resendAvailableAt));
      setStatus("idle");
      setNote("");
      setDigits(emptyDigits());
      toast({ title: "Code sent" });
      later(() => focusCell(0), 100);
    } catch (error) {
      if (!mounted.current) return;
      if (isApiError(error) && error.code === "code_attempts_exhausted") {
        setStatus("locked");
      } else if (isApiError(error) && error.code === "resend_too_soon" && error.retryAfter) {
        setCooldown(error.retryAfter);
      } else {
        toast({
          title: "Couldn't send a new code",
          description:
            isApiError(error) && error.code === "resend_limit_reached"
              ? "Too many codes sent. Change the email or try again in a while."
              : describeError(error),
        });
      }
    } finally {
      if (mounted.current) setResending(false);
    }
  };

  const problem =
    status === "refused"
      ? { title: "We can't sign you in.", sub: note, tone: "error" as const }
      : status === "wrong"
      ? { title: "That code doesn't look right.", sub: note, tone: "error" as const }
      : status === "failed"
        ? { title: "We couldn't check that code.", sub: note, tone: "error" as const }
        : status === "expired"
          ? { title: "This code has expired.", sub: "Request a new code to continue.", tone: "muted" as const }
          : status === "locked"
            ? {
                title: "Too many wrong codes.",
                sub: "Request a new code to continue.",
                tone: "muted" as const,
              }
            : null;

  return (
    <div className="flex flex-1 flex-col">
      <h1 className="font-display text-3xl leading-tight">
        {challenge.codeSupplied ? "Enter your code." : "Check your inbox."}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {challenge.codeSupplied
          ? `Type the ${OTP_CODE_LENGTH}-digit code you were given for`
          : `We sent a ${OTP_CODE_LENGTH}-digit code to`}
      </p>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2">
        <p className="break-all text-sm font-semibold text-foreground">{email}</p>
        <button
          type="button"
          onClick={onChangeEmail}
          aria-label="Change email"
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-1 text-xs font-semibold text-primary-ink transition hover:opacity-80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PencilLine className="h-3.5 w-3.5" aria-hidden /> Change
        </button>
      </div>

      <div
        className="mt-7 flex gap-2"
        role="group"
        aria-label={`${OTP_CODE_LENGTH}-digit verification code`}
      >
        {digits.map((digit, i) => (
          <input
            key={i}
            ref={(el) => {
              inputsRef.current[i] = el;
            }}
            value={digit}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            aria-label={`Digit ${i + 1} of ${OTP_CODE_LENGTH}`}
            disabled={locked}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            onPaste={handlePaste}
            className={cn(
              "field-paper h-16 min-w-0 flex-1 rounded-[0.8rem] border-2 text-center font-shout text-[2.1rem] outline-hidden transition-all duration-200",
              (status === "wrong" || status === "failed") && "border-destructive",
              // Verified: the paper stays (a see-through tint over it left the
              // dark digits on a dark page in the dark theme); the border and the
              // digits turn the success colour. The boxes are disabled by then, and
              // Android's WebView fades disabled text unless told otherwise.
              status === "success" &&
                "border-success text-success disabled:opacity-100 disabled:[-webkit-text-fill-color:currentColor]",
              (status === "expired" || status === "locked") && "opacity-60",
              digit && status !== "wrong" && status !== "success" && "border-foreground/30",
              "focus:border-foreground/50 focus:ring-2 focus:ring-foreground/10 disabled:cursor-not-allowed",
            )}
          />
        ))}
      </div>

      {/* Problems with the code appear right under it, easing the line below down. */}
      <AnimatePresence initial={false} mode="wait">
        {problem && (
          <motion.div
            key={status}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.22, ease: EASE_OUT_QUINT }}
            className="overflow-hidden"
          >
            <div className="pt-3">
              {problem.tone === "error" ? (
                // The shake stays: it answers the student's own action (a wrong
                // code) and says "this didn't take" before they read a word.
                <motion.div
                  initial={{ x: 0 }}
                  animate={{ x: [0, -5, 5, -3, 0] }}
                  transition={{ duration: 0.4 }}
                >
                  <InlineError title={problem.title} detail={problem.sub} />
                </motion.div>
              ) : (
                // A notice, not an error (a code was resent): plain text.
                <p role="status" className="text-[0.8rem] leading-snug">
                  <span className="font-medium text-foreground/80">{problem.title}</span>{" "}
                  <span className="text-muted-foreground">{problem.sub}</span>
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* One fixed-height line: resend controls, swapped in place while checking or once verified. */}
      <div className="mt-4 min-h-6 text-sm">
        <AnimatePresence mode="wait" initial={false}>
          {status === "verifying" ? (
            <motion.p
              key="checking"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex items-center gap-2 text-muted-foreground"
            >
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking your
              code…
            </motion.p>
          ) : status === "success" ? (
            <motion.p
              key="verified"
              initial={{ opacity: 0, scale: reduce ? 1 : 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="flex origin-left items-center gap-2 font-semibold text-success"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden /> Verified
            </motion.p>
          ) : status === "refused" ? (
            // Nothing to resend: another code would be refused the same way.
            <motion.p
              key="refused"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="text-muted-foreground"
            >
              Another code won't change this.
            </motion.p>
          ) : (
            <motion.p
              key="resend"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex flex-wrap items-center gap-x-1.5 gap-y-1"
            >
              {/* Nothing was emailed for a supplied code, so there is nothing
                  to resend and no inbox to blame. Saying so stops a reviewer
                  pressing a button that cannot help them. */}
              {challenge.codeSupplied ? (
                <span className="text-muted-foreground">
                  No email is sent for this account.
                </span>
              ) : (
                <>
                  <span className="text-muted-foreground">Didn't get a code?</span>
                  {cooldown > 0 ? (
                    <span className="tabular-nums text-muted-foreground">
                      Resend in {formatCountdown(cooldown)}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void resend()}
                      disabled={resending}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded font-semibold text-primary-ink transition hover:opacity-80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
                    >
                      {resending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                      {resending ? "Sending…" : "Resend code"}
                    </button>
                  )}
                </>
              )}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
