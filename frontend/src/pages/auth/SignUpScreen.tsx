import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { AuthShell } from "@/components/auth/AuthShell";
import { CameraStep } from "@/components/signup/CameraStep";
import { GoogleResultStep, type GoogleStatus } from "@/components/signup/GoogleResultStep";
import { GoogleSignInButton } from "@/components/signup/GoogleSignInButton";
import { HumanIntroStep } from "@/components/signup/HumanIntroStep";
import { JoinCampusForm } from "@/components/signup/JoinCampusForm";
import { OtpStep } from "@/components/signup/OtpStep";
import { IdCardStep } from "@/components/signup/IdCardStep";
import { VerificationSuccessStep } from "@/components/signup/VerificationSuccessStep";
import { VerifiedStep } from "@/components/signup/VerifiedStep";
import { useToast } from "@/components/ui/use-toast";
import { useClientConfig } from "@/hooks/useClientConfig";
import { useTimeouts } from "@/hooks/useTimeouts";
import { isNotACollegeGoogleAccount, signInProblem, type AuthProblem } from "@/lib/authErrors";
import { EASE_OUT_QUINT, STEP_SLIDE_VARIANTS } from "@/lib/motion";
import { isInstalledApp } from "@/lib/platform";
import { authService, otpService, type OtpChallenge, type SignInResult } from "@/services";
import { emailInCredential } from "@/services/google/googleIdentity";
import { useApp } from "@/state/useApp";

type SignUpStep =
  | "join"
  | "otp"
  | "googleResult"
  | "verified"
  | "humanIntro"
  | "camera"
  | "idCard"
  | "verifiedFinal";

interface GoogleState {
  status: GoogleStatus;
  message: string | null;
  /** The Google account's address, for "Signed in as …" (display only). */
  email: string | null;
}

/** Pause on "College verified ✓" before moving on. */
const GOOGLE_VERIFIED_HOLD_MS = 1100;

export default function SignUpScreen() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { session, onboardingComplete, completeSignIn } = useApp();
  const reduce = useReducedMotion();
  const later = useTimeouts();
  const clientConfig = useClientConfig();

  // Where to start, decided once when the screen opens. Someone already signed
  // in has proven their email: pick up after that step. Someone who has also
  // passed the human check has nothing left to do here.
  const [entryRedirect] = useState(() => {
    // Someone waiting on their college ID is signed in too, and sending them
    // back to the first screen would ask them to join all over again.
    if (session.status === "awaitingCollege") return ROUTES.checking;
    if (session.status !== "signedIn" || !session.user.humanVerified) return null;
    return onboardingComplete ? ROUTES.campus : ROUTES.onboarding;
  });
  const [step, setStep] = useState<SignUpStep>(() =>
    session.status === "signedIn" ? "verified" : "join",
  );
  const [dir, setDir] = useState(1);
  const [email, setEmail] = useState("");
  // Optional, offered beside the address; sent once, when the account is made.
  const [phone, setPhone] = useState("");
  const [problem, setProblem] = useState<AuthProblem | null>(null);
  const [sending, setSending] = useState(false);
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const [google, setGoogle] = useState<GoogleState>({
    status: "verifying",
    message: null,
    email: null,
  });

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const go = useCallback((next: SignUpStep, direction = 1) => {
    setDir(direction);
    setStep(next);
  }, []);

  /**
   * The server has signed them in. Someone whose profile is already finished
   * is taken straight back to Discover; everyone else goes on to the human check.
   */
  const signedIn = useCallback(
    async (result: SignInResult) => {
      const outcome = await completeSignIn(result);
      if (!mounted.current) return;
      if (!outcome) {
        // The profile didn't load: the app's guarded screens offer a retry.
        navigate(ROUTES.campus, { replace: true });
        return;
      }
      const finished = outcome.onboardingComplete;
      if (finished && result.user.humanVerified) {
        toast({ title: "Welcome back", description: "You already have an account, so you're logged in." });
        navigate(ROUTES.campus, { replace: true });
        return;
      }
      if (result.user.humanVerified) {
        navigate(ROUTES.onboarding, { replace: true });
        return;
      }
      go("verified");
    },
    [completeSignIn, go, navigate, toast],
  );

  // — College email path: the server decides whether the address is a college one. —
  const sendCode = async () => {
    if (sending) return;
    const clean = email.trim().toLowerCase();
    setProblem(null);
    setSending(true);
    try {
      const issued = await otpService.start(clean);
      if (!mounted.current) return;
      setChallenge(issued);
      setEmail(issued.email);
      go("otp");
    } catch (error) {
      if (mounted.current) setProblem(signInProblem(error));
    } finally {
      if (mounted.current) setSending(false);
    }
  };

  // — Google path: Google's button hands us an ID token; only the API can verify it. —
  const googleCredential = async (credential: string) => {
    const accountEmail = emailInCredential(credential);
    setGoogle({ status: "verifying", message: null, email: accountEmail });
    go("googleResult");
    try {
      const result = await authService.signInWithGoogle(credential);
      if (!mounted.current) return;
      setGoogle({ status: "verified", message: null, email: result.user.email });
      later(() => void signedIn(result), GOOGLE_VERIFIED_HOLD_MS);
    } catch (error) {
      if (!mounted.current) return;
      if (isNotACollegeGoogleAccount(error)) {
        setGoogle({ status: "wrong", message: null, email: accountEmail });
        return;
      }
      const { title, detail } = signInProblem(error);
      setGoogle({ status: "error", message: `${title} ${detail}`, email: accountEmail });
    }
  };

  // Their profile starts here, once both the email and the human check are done.
  const finish = () => navigate(ROUTES.onboarding, { replace: true });

  // Deliberate back navigation — progress is never silently destroyed.
  const backActions: Record<SignUpStep, (() => void) | undefined> = {
    join: () => navigate(ROUTES.welcome),
    otp: () => go("join", -1),
    googleResult: google.status === "verified" ? undefined : () => go("join", -1),
    verified: () => go("join", -1),
    humanIntro: () => go("verified", -1),
    camera: () => go("humanIntro", -1),
    // No way back from the card: the live check is already recorded, and
    // retaking it would mean doing the whole thing again for nothing.
    idCard: undefined,
    verifiedFinal: undefined,
  };

  if (entryRedirect) return <Navigate to={entryRedirect} replace />;

  // Google refuses sign-in inside an app's WebView, and home-screen web apps can't
  // finish its popup on iPhone, so installed apps use the email code.
  const googleClientId = isInstalledApp() ? null : (clientConfig?.googleClientId ?? null);

  const renderStep = (current: SignUpStep): ReactNode => {
    switch (current) {
      case "join":
        return (
          <JoinCampusForm
            email={email}
            phone={phone}
            onPhoneChange={setPhone}
            onEmailChange={(value) => {
              setEmail(value);
              if (problem) setProblem(null);
            }}
            onVerify={() => void sendCode()}
            sending={sending}
            problem={problem}
            google={
              googleClientId ? (
                <GoogleSignInButton
                  clientId={googleClientId}
                  onCredential={(credential) => void googleCredential(credential)}
                />
              ) : null
            }
            onLogin={() => navigate(ROUTES.login)}
          />
        );
      case "otp":
        return challenge ? (
          <OtpStep
            challenge={challenge}
            phone={phone.trim() || undefined}
            onVerified={(result) => void signedIn(result)}
            onChangeEmail={() => go("join", -1)}
          />
        ) : null;
      case "googleResult":
        return (
          <GoogleResultStep
            status={google.status}
            message={google.message}
            email={google.email}
            onRetry={() => go("join", -1)}
            onAnotherAccount={() => go("join", -1)}
            onUseEmail={() => go("join", -1)}
          />
        );
      case "verified":
        return <VerifiedStep onContinue={() => go("humanIntro")} />;
      case "humanIntro":
        return <HumanIntroStep onContinue={() => go("camera")} />;
      case "camera":
        return <CameraStep onDone={() => go("idCard")} />;
      case "idCard":
        return <IdCardStep onDone={() => go("verifiedFinal")} />;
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
    </AuthShell>
  );
}
