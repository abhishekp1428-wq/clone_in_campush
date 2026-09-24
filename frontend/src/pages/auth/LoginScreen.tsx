import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Loader2, Mail, SearchX } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { AuthShell } from "@/components/auth/AuthShell";
import { TextField } from "@/components/auth/TextField";
import { OtpStep } from "@/components/signup/OtpStep";
import { EASE_OUT_QUINT, STEP_SLIDE_VARIANTS } from "@/lib/motion";
import { collegeVerificationService, otpService } from "@/services";
import { useApp } from "@/state/useApp";

type LoginStep = "email" | "code" | "noAccount";

/**
 * Log in the way you joined: your college email and a one-time code, no
 * password. The code proves the email is yours; your account then comes back
 * with everything in it. An email with no account yet can go straight on to
 * joining, already verified.
 */
export default function LoginScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const { logInWithVerifiedEmail } = useApp();
  const reduce = useReducedMotion();
  const [step, setStep] = useState<LoginStep>("email");
  const [dir, setDir] = useState(1);
  const [email, setEmail] = useState("");
  const [error, setError] = useState(false);
  const [sending, setSending] = useState(false);
  const [expiresAt, setExpiresAt] = useState(0);

  const go = (next: LoginStep, direction = 1) => {
    setDir(direction);
    setStep(next);
  };

  // Back to wherever they came from on this site (the landing page, Welcome…),
  // or to the start when they opened Login directly.
  const leave = () => {
    if (location.key !== "default") navigate(-1);
    else navigate(ROUTES.root, { replace: true });
  };

  // noValidate: the screen shows its own error instead of the browser's bubble.
  const sendCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    const clean = email.trim().toLowerCase();
    if (!collegeVerificationService.isCollegeEmail(clean)) {
      setError(true);
      return;
    }
    setError(false);
    setSending(true);
    const dispatch = await otpService.sendCode(clean);
    setSending(false);
    setEmail(clean);
    setExpiresAt(dispatch.expiresAt);
    go("code");
  };

  // The code proved the email is theirs: bring their account back.
  const restore = async () => {
    const account = await logInWithVerifiedEmail(email);
    if (!account) {
      go("noAccount");
      return;
    }
    navigate(account.profile ? ROUTES.discover : ROUTES.onboarding, { replace: true });
  };

  const backActions: Record<LoginStep, () => void> = {
    email: leave,
    code: () => go("email", -1),
    noAccount: () => go("email", -1),
  };

  const renderStep = (current: LoginStep): ReactNode => {
    switch (current) {
      case "email":
        return (
          <form noValidate onSubmit={(event) => void sendCode(event)} className="flex flex-1 flex-col">
            <h1 className="font-display text-3xl leading-tight">Welcome back.</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Log in with your college email. We'll send you a code, so there's no password to
              remember.
            </p>

            <div className="mt-7">
              <TextField
                label="College email"
                icon={Mail}
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value.toLowerCase());
                  if (error) setError(false);
                }}
                placeholder="you@college.edu"
                aria-invalid={error}
              />
              <div className="mt-2.5 min-h-[2.6rem]">
                {error ? (
                  <motion.p
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    role="alert"
                    className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
                  >
                    Use your college email.
                    <span className="mt-0.5 block font-normal text-muted-foreground">
                      It's the one you joined Campus Crush with.
                    </span>
                  </motion.p>
                ) : (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    The college email you joined with.
                  </p>
                )}
              </div>
            </div>

            <motion.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              disabled={sending}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-foreground py-4 text-sm font-semibold text-background transition-[filter,opacity] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-70"
            >
              {sending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Sending code…
                </>
              ) : (
                <>
                  Send code <ArrowRight className="h-4 w-4" aria-hidden />
                </>
              )}
            </motion.button>

            <div className="mt-auto pt-6">
              <button
                type="button"
                onClick={() => navigate(ROUTES.signup, { replace: true })}
                className="min-h-11 w-full text-center text-sm text-muted-foreground transition hover:text-foreground"
              >
                New here? <span className="font-semibold text-foreground">Join your campus</span>
              </button>
            </div>
          </form>
        );
      case "code":
        return (
          <OtpStep
            email={email}
            expiresAt={expiresAt}
            onVerified={() => void restore()}
            onChangeEmail={() => go("email", -1)}
          />
        );
      case "noAccount":
        return (
          <div className="flex flex-1 flex-col">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary-ink">
              <SearchX className="h-6 w-6" aria-hidden />
            </span>
            <h1 className="mt-6 font-display text-3xl leading-tight">No account for that email.</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              We couldn't find a Campus Crush account for{" "}
              <span className="break-all font-semibold text-foreground">{email}</span>. It's
              verified now, so joining picks up right from here.
            </p>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => navigate(ROUTES.signup, { replace: true, state: { verifiedEmail: email } })}
              className="mt-8 flex w-full items-center justify-center gap-2 rounded-full bg-foreground py-4 text-sm font-semibold text-background transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Join with this email <ArrowRight className="h-4 w-4" aria-hidden />
            </motion.button>
            <button
              type="button"
              onClick={() => {
                setEmail("");
                go("email", -1);
              }}
              className="mt-3 min-h-11 w-full rounded-full text-sm font-semibold text-foreground/80 transition hover:text-foreground"
            >
              Use a different email
            </button>
          </div>
        );
    }
  };

  return (
    <AuthShell onBack={backActions[step]}>
      <AnimatePresence mode="wait" custom={dir}>
        <motion.div
          key={step}
          custom={dir}
          variants={STEP_SLIDE_VARIANTS}
          initial="enter"
          animate="center"
          exit="exit"
          transition={reduce ? { duration: 0.15 } : { duration: 0.3, ease: EASE_OUT_QUINT }}
          className="flex flex-1 flex-col"
        >
          {renderStep(step)}
        </motion.div>
      </AnimatePresence>
    </AuthShell>
  );
}
