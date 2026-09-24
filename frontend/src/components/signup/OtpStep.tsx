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
import { OTP_CODE_LENGTH, RESEND_COOLDOWN_S } from "@/config/signup";
import { useTimeouts } from "@/hooks/useTimeouts";
import { formatCountdown } from "@/lib/date";
import { EASE_OUT_QUINT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { otpService } from "@/services";

type OtpStatus = "idle" | "verifying" | "success" | "wrong" | "expired";

const LAST_INDEX = OTP_CODE_LENGTH - 1;
const FIRST_FOCUS_DELAY_MS = 500;
const SUCCESS_HOLD_MS = 900;
const EXPIRY_CHECK_MS = 1000;

const emptyDigits = () => Array<string>(OTP_CODE_LENGTH).fill("");

interface OtpStepProps {
  email: string;
  /** When the code sent for this screen stops being accepted (epoch ms). */
  expiresAt: number;
  onVerified: () => void;
  onChangeEmail: () => void;
}

export function OtpStep({
  email,
  expiresAt: initialExpiresAt,
  onVerified,
  onChangeEmail,
}: OtpStepProps) {
  const reduce = useReducedMotion();
  const { toast } = useToast();
  const later = useTimeouts();
  const [digits, setDigits] = useState(emptyDigits);
  const [status, setStatus] = useState<OtpStatus>("idle");
  const [expiresAt, setExpiresAt] = useState(initialExpiresAt);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_S);
  const [resending, setResending] = useState(false);
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const mounted = useRef(true);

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
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  // Code expiry.
  useEffect(() => {
    if (status === "success" || status === "expired") return;
    const id = window.setInterval(() => {
      if (Date.now() >= expiresAt) {
        setStatus("expired");
        setDigits(emptyDigits());
      }
    }, EXPIRY_CHECK_MS);
    return () => window.clearInterval(id);
  }, [expiresAt, status]);

  const locked =
    status === "verifying" || status === "expired" || status === "success";

  const submit = async (code: string) => {
    setStatus("verifying");
    const ok = await otpService.verifyCode(email, code);
    if (!mounted.current) return;
    if (ok) {
      setStatus("success");
      later(onVerified, SUCCESS_HOLD_MS);
    } else {
      setStatus("wrong");
      setDigits(emptyDigits());
      later(() => focusCell(0), 140);
    }
  };

  // Typing, autofill and multi-digit input all land here; extra digits spill
  // into the following cells.
  const handleChange = (index: number, raw: string) => {
    if (locked) return;
    const clean = raw.replace(/\D/g, "");
    if (status === "wrong") setStatus("idle");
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
      if (status === "wrong") setStatus("idle");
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

  const resend = async () => {
    if (cooldown > 0 || resending) return;
    setResending(true);
    const dispatch = await otpService.resendCode(email);
    if (!mounted.current) return;
    setResending(false);
    setExpiresAt(dispatch.expiresAt);
    setCooldown(RESEND_COOLDOWN_S);
    setStatus("idle");
    setDigits(emptyDigits());
    toast({ title: "Code sent" });
    later(() => focusCell(0), 100);
  };

  return (
    <div className="flex flex-1 flex-col">
      <h1 className="font-display text-3xl leading-tight">Check your inbox.</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        We sent a {OTP_CODE_LENGTH}-digit code to
      </p>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2">
        <p className="break-all text-sm font-semibold text-foreground">{email}</p>
        <button
          type="button"
          onClick={onChangeEmail}
          aria-label="Change email"
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-1 text-xs font-semibold text-primary-ink transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              "h-14 min-w-0 flex-1 rounded-2xl border bg-card text-center font-display text-2xl outline-none transition-all duration-200",
              status === "wrong" && "border-destructive",
              status === "success" && "border-emerald-400 bg-emerald-500/10",
              status === "expired" && "opacity-60",
              digit && status !== "wrong" && status !== "success" && "border-foreground/30",
              "focus:border-foreground/50 focus:ring-2 focus:ring-foreground/10 disabled:cursor-not-allowed",
            )}
          />
        ))}
      </div>

      {/* Problems with the code appear right under it, easing the line below down. */}
      <AnimatePresence initial={false} mode="wait">
        {(status === "wrong" || status === "expired") && (
          <motion.div
            key={status}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.22, ease: EASE_OUT_QUINT }}
            className="overflow-hidden"
          >
            <div className="pt-3">
              {status === "wrong" ? (
                <motion.div
                  initial={{ x: 0 }}
                  animate={{ x: [0, -5, 5, -3, 0] }}
                  transition={{ duration: 0.4 }}
                  role="alert"
                  className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
                >
                  That code doesn't look right.
                  <span className="mt-0.5 block font-normal text-muted-foreground">
                    Check the code in your email and try again.
                  </span>
                </motion.div>
              ) : (
                <div
                  role="alert"
                  className="rounded-xl bg-muted px-3.5 py-2.5 text-xs font-medium text-foreground/80"
                >
                  This code has expired.
                  <span className="mt-0.5 block font-normal text-muted-foreground">
                    Request a new code to continue.
                  </span>
                </div>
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
              className="flex origin-left items-center gap-2 font-semibold text-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden /> Verified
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
                  className="inline-flex min-h-11 items-center gap-1.5 rounded font-semibold text-primary-ink transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
                >
                  {resending && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  )}
                  {resending ? "Sending…" : "Resend code"}
                </button>
              )}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {otpService.demoCode && (
        <p className="mt-auto pt-6 text-center text-[0.7rem] leading-relaxed text-muted-foreground">
          Demo mode — no email is sent. Use code{" "}
          <span className="font-semibold tracking-wider text-foreground">
            {otpService.demoCode}
          </span>
          .
        </p>
      )}
    </div>
  );
}
