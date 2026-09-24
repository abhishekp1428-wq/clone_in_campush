import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { AuthShell } from "@/components/auth/AuthShell";
import { CameraStep } from "@/components/signup/CameraStep";
import { GoogleOAuthPopup } from "@/components/signup/GoogleOAuthPopup";
import {
  GoogleResultStep,
  type GoogleStatus,
} from "@/components/signup/GoogleResultStep";
import { HumanIntroStep } from "@/components/signup/HumanIntroStep";
import { JoinCampusForm } from "@/components/signup/JoinCampusForm";
import { OtpStep } from "@/components/signup/OtpStep";
import { VerificationSuccessStep } from "@/components/signup/VerificationSuccessStep";
import { VerifiedStep } from "@/components/signup/VerifiedStep";
import { useToast } from "@/components/ui/use-toast";
import { useTimeouts } from "@/hooks/useTimeouts";
import { EASE_OUT_QUINT, STEP_SLIDE_VARIANTS } from "@/lib/motion";
import { isRecord } from "@/lib/parse";
import {
  collegeVerificationService,
  googleAuthService,
  otpService,
} from "@/services";
import { useApp } from "@/state/useApp";

type SignUpStep =
  | "join"
  | "otp"
  | "googleResult"
  | "verified"
  | "humanIntro"
  | "camera"
  | "verifiedFinal";

interface GoogleState {
  status: GoogleStatus;
  email: string | null;
}

/** Pause on "College verified ✓" before moving on. */
const GOOGLE_VERIFIED_HOLD_MS = 1100;

/** A college email Login already verified with a code, handed over to join. */
function handedOverEmail(state: unknown): string | null {
  if (!isRecord(state) || typeof state.verifiedEmail !== "string") return null;
  return collegeVerificationService.isCollegeEmail(state.verifiedEmail) ? state.verifiedEmail : null;
}

export default function SignUpScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const { signupDraft, beginVerifiedSignup, logInWithVerifiedEmail } = useApp();
  const reduce = useReducedMotion();
  const later = useTimeouts();

  const [handedOver] = useState(() => handedOverEmail(location.state));
  const [step, setStep] = useState<SignUpStep>(handedOver ? "verified" : "join");
  const [dir, setDir] = useState(1);
  const [email, setEmail] = useState(handedOver ?? signupDraft?.email ?? "");
  /** The college email this sign-up has proven — by code, by Google, or at Login. */
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(handedOver);
  const [emailError, setEmailError] = useState(false);
  const [sending, setSending] = useState(false);
  const [otpExpiresAt, setOtpExpiresAt] = useState(0);
  const [google, setGoogle] = useState<GoogleState>({
    status: "connecting",
    email: null,
  });
  const [googlePopupOpen, setGooglePopupOpen] = useState(false);
  const [googleSession] = useState(() => googleAuthService.startSignIn());

  // The in-flight Google attempt; aborted when the student backs out of it.
  const attemptRef = useRef<AbortController | null>(null);
  useEffect(() => () => attemptRef.current?.abort(), []);

  const go = useCallback((next: SignUpStep, direction = 1) => {
    setDir(direction);
    setStep(next);
  }, []);

  const newAttempt = () => {
    attemptRef.current = new AbortController();
    return attemptRef.current.signal;
  };
  const cancelGoogleAttempt = () => attemptRef.current?.abort();

  // — College email path —
  const verifyEmail = async () => {
    if (sending) return;
    const clean = email.trim().toLowerCase();
    if (!collegeVerificationService.isCollegeEmail(clean)) {
      setEmailError(true);
      return;
    }
    setEmailError(false);
    setSending(true);
    const dispatch = await otpService.sendCode(clean);
    setSending(false);
    setOtpExpiresAt(dispatch.expiresAt);
    setEmail(clean);
    go("otp");
  };

  /**
   * The email is proven theirs. Someone who already has a profile is logged
   * straight back in rather than starting a second one; everyone else goes on
   * to the human check.
   */
  const emailVerified = async (proven: string, signal?: AbortSignal) => {
    const account = await logInWithVerifiedEmail(proven);
    if (signal?.aborted) return;
    if (account?.profile) {
      toast({ title: "Welcome back", description: "You already have an account, so you're logged in." });
      navigate(ROUTES.discover, { replace: true });
      return;
    }
    setVerifiedEmail(proven);
    go("verified");
  };

  // — Google path —
  const runGoogleAccount = async (accountEmail: string) => {
    const signal = newAttempt();
    setGoogle({ status: "verifying", email: accountEmail });
    go("googleResult");
    const { verified } =
      await collegeVerificationService.verifyGoogleAccount(accountEmail);
    if (signal.aborted) return;
    if (verified) {
      setGoogle((g) => ({ ...g, status: "verified" }));
      later(() => {
        if (!signal.aborted) void emailVerified(accountEmail.trim().toLowerCase(), signal);
      }, GOOGLE_VERIFIED_HOLD_MS);
    } else {
      setGoogle((g) => ({ ...g, status: "wrong" }));
    }
  };

  const startGoogle = async () => {
    const signal = newAttempt();
    setGoogle({ status: "connecting", email: null });
    go("googleResult");
    const result = await googleSession.connect(signal);
    if (signal.aborted) return;
    if (!result.ok) {
      setGoogle({ status: "error", email: null });
      return;
    }
    go("join", -1);
    setGooglePopupOpen(true);
  };

  const connectAnotherAccount = async (customEmail: string) => {
    setGooglePopupOpen(false);
    const signal = newAttempt();
    setGoogle({ status: "connecting", email: customEmail });
    go("googleResult");
    const result = await googleSession.connectAccount(customEmail, signal);
    if (signal.aborted) return;
    if (!result.ok) {
      setGoogle((g) => ({ ...g, status: "error" }));
      return;
    }
    void runGoogleAccount(customEmail);
  };

  // After a connection error: re-check the account if we know it, else start over.
  const retryGoogleConnect = () => {
    if (google.email) void runGoogleAccount(google.email);
    else void startGoogle();
  };

  const closeGooglePopup = useCallback(() => setGooglePopupOpen(false), []);

  // Their account opens here, once both the email and the human check are done.
  const finish = () => {
    beginVerifiedSignup(verifiedEmail ?? email);
    navigate(ROUTES.onboarding, { replace: true });
  };

  // Deliberate back navigation — progress is never silently destroyed.
  const backActions: Record<SignUpStep, (() => void) | undefined> = {
    join: () => navigate(ROUTES.welcome),
    otp: () => go("join", -1),
    googleResult: () => {
      cancelGoogleAttempt();
      go("join", -1);
    },
    verified: () => go("join", -1),
    humanIntro: () => go("verified", -1),
    camera: () => go("humanIntro", -1),
    verifiedFinal: undefined,
  };

  const renderStep = (current: SignUpStep): ReactNode => {
    switch (current) {
      case "join":
        return (
          <JoinCampusForm
            email={email}
            onEmailChange={(value) => {
              setEmail(value);
              if (emailError) setEmailError(false);
            }}
            onVerify={() => void verifyEmail()}
            sending={sending}
            error={emailError}
            onGoogle={() => void startGoogle()}
            onLogin={() => navigate(ROUTES.login)}
          />
        );
      case "otp":
        return (
          <OtpStep
            email={email}
            expiresAt={otpExpiresAt}
            onVerified={() => void emailVerified(email)}
            onChangeEmail={() => go("join", -1)}
          />
        );
      case "googleResult":
        return (
          <GoogleResultStep
            status={google.status}
            email={google.email}
            onRetry={retryGoogleConnect}
            onAnotherAccount={() => {
              cancelGoogleAttempt();
              setGoogle({ status: "connecting", email: null });
              go("join", -1);
              setGooglePopupOpen(true);
            }}
            onUseEmail={() => go("join", -1)}
          />
        );
      case "verified":
        return <VerifiedStep onContinue={() => go("humanIntro")} />;
      case "humanIntro":
        return <HumanIntroStep onContinue={() => go("camera")} />;
      case "camera":
        return <CameraStep onDone={() => go("verifiedFinal")} />;
      case "verifiedFinal":
        return <VerificationSuccessStep onContinue={finish} />;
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
          transition={
            reduce ? { duration: 0.15 } : { duration: 0.3, ease: EASE_OUT_QUINT }
          }
          className="flex flex-1 flex-col"
        >
          {renderStep(step)}
        </motion.div>
      </AnimatePresence>
      <GoogleOAuthPopup
        open={googlePopupOpen}
        onSelect={(accountEmail) => {
          setGooglePopupOpen(false);
          void runGoogleAccount(accountEmail);
        }}
        onUseAnother={(customEmail) => void connectAnotherAccount(customEmail)}
        onClose={closeGooglePopup}
      />
    </AuthShell>
  );
}
