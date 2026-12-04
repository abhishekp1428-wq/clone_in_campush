import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Loader2, Mail, SearchX } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { AuthShell } from "@/components/auth/AuthShell";
import { TextField } from "@/components/auth/TextField";
import { OtpStep } from "@/components/signup/OtpStep";
import { COLLEGE_EMAIL_DOMAIN } from "@/config/campus";
import { signInProblem, type AuthProblem } from "@/lib/authErrors";
import { EASE_OUT_QUINT, STEP_SLIDE_VARIANTS } from "@/lib/motion";
import { otpService, type OtpChallenge, type SignInResult } from "@/services";
import { fullyVerified } from "@/services/auth/AuthService";
import { useApp } from "@/state/useApp";
import { InlineError } from "@/components/ui/Feedback";

type LoginStep = "email" | "code" | "noAccount";

/**
 * Log in the way you joined: your campus email and a one-time code, no
 * password. The code proves the email is yours and the server signs you in;
 * your profile then comes back. An email that had no account yet has one now,
 * so it goes straight on to joining.
 */
export default function LoginScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const { session, onboardingComplete, completeSignIn } = useApp();
  const reduce = useReducedMotion();
  const [step, setStep] = useState<LoginStep>("email");
  const [dir, setDir] = useState(1);
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState<AuthProblem | null>(null);
  const [sending, setSending] = useState(false);
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  /** Set once this screen signed someone in, so it isn't redirected mid-step. */
  const [signedInHere, setSignedInHere] = useState(false);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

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
    setProblem(null);
    setSending(true);
    try {
      const issued = await otpService.start(clean);
      if (!mounted.current) return;
      setEmail(issued.email);
      setChallenge(issued);
      go("code");
    } catch (error) {
      if (mounted.current) setProblem(signInProblem(error));
    } finally {
      if (mounted.current) setSending(false);
    }
  };

  // The server signed them in: bring their profile back, or carry on joining.
  const signedIn = async (result: SignInResult) => {
    setSignedInHere(true);
    const outcome = await completeSignIn(result);
    if (!mounted.current) return;
    if (!outcome) {
      // The profile didn't load: the app's guarded screens offer a retry.
      navigate(ROUTES.campus, { replace: true });
      return;
    }
    const finished = outcome.onboardingComplete;
    if (result.isNewUser) go("noAccount");
    else if (!fullyVerified(result.user)) navigate(ROUTES.signup, { replace: true });
    else navigate(finished ? ROUTES.campus : ROUTES.onboarding, { replace: true });
  };

  const backActions: Record<LoginStep, () => void> = {
    email: leave,
    code: () => go("email", -1),
    noAccount: () => go("email", -1),
  };

  // Already signed in on this browser: nothing to log in to.
  if (session.status === "signedIn" && !signedInHere) {
    const next = !fullyVerified(session.user)
      ? ROUTES.signup
      : onboardingComplete
        ? ROUTES.campus
        : ROUTES.onboarding;
    return <Navigate to={next} replace />;
  }

  const renderStep = (current: LoginStep): ReactNode => {
    switch (current) {
      case "email":
        return (
          <form noValidate onSubmit={(event) => void sendCode(event)} className="flex flex-1 flex-col">
            <h1 className="font-display text-3xl leading-tight">Welcome back.</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Enter the address you joined with. We'll send you a code, so there's no
              password to remember.
            </p>

            <div className="mt-7">
              <TextField
                label="Email"
                icon={Mail}
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value.toLowerCase());
                  if (problem) setProblem(null);
                }}
                placeholder={`you@${COLLEGE_EMAIL_DOMAIN}`}
                aria-invalid={problem !== null}
              />
              <div className="mt-2.5 min-h-[2.6rem]">
                {problem ? (
                  <InlineError title={problem.title} detail={problem.detail} />
                ) : (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    The address you joined Campus Crush with.
                  </p>
                )}
              </div>
            </div>

            <motion.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              disabled={sending}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-primary py-4 text-sm font-semibold text-ink transition-[filter,opacity] hover:brightness-105 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-70"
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

            <div className="mt-auto pt-4">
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
        return challenge ? (
          <OtpStep
            challenge={challenge}
            onVerified={(result) => void signedIn(result)}
            onChangeEmail={() => go("email", -1)}
          />
        ) : null;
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
              onClick={() => navigate(ROUTES.signup, { replace: true })}
              className="mt-8 flex w-full items-center justify-center gap-2 rounded-full bg-primary py-4 text-sm font-semibold text-ink transition-[filter] hover:brightness-105 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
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
