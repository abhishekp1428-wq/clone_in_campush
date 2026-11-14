import { motion } from "framer-motion";
import { ArrowRight, Loader2, Mail, Phone } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { TextField } from "@/components/auth/TextField";
import { InlineError } from "@/components/ui/Feedback";

/** A problem shown under the email field. */
export interface FormProblem {
  title: string;
  detail: string;
}

interface JoinCampusFormProps {
  email: string;
  onEmailChange: (email: string) => void;
  /** Optional, and only ever used to reach them about their college ID. */
  phone: string;
  onPhoneChange: (phone: string) => void;
  onVerify: () => void;
  sending: boolean;
  /** Shown under the field, e.g. "Use your college email." or a sending failure. */
  problem: FormProblem | null;
  /** The "Continue with Google" control, or null when Google sign-in is off. */
  google: ReactNode;
  onLogin: () => void;
}

export function JoinCampusForm({
  email,
  onEmailChange,
  phone,
  onPhoneChange,
  onVerify,
  sending,
  problem,
  google,
  onLogin,
}: JoinCampusFormProps) {
  // noValidate: the screen shows its own error instead of the browser's bubble.
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onVerify();
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-1 flex-col">
      <h1 className="font-display text-3xl leading-tight">Join your campus.</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Campus Crush is for students, one college at a time.
      </p>

      <div className="mt-7">
        <TextField
          label="College email"
          icon={Mail}
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => onEmailChange(e.target.value.toLowerCase())}
          placeholder="you@college.edu"
          aria-invalid={problem !== null}
        />
        <div className="mt-2.5 min-h-[2.6rem]">
          {problem ? (
            <InlineError title={problem.title} detail={problem.detail} />
          ) : (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Your college email gets you in straight away.
            </p>
          )}
        </div>
      </div>

      {/* Nobody is shut out for not having their college address yet: they can
          join with any email and prove the college with a photo of their ID
          instead. The number is so we can tell them when it's confirmed. */}
      <div className="mt-1">
        <TextField
          label="Phone number (optional)"
          icon={Phone}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => onPhoneChange(e.target.value)}
          placeholder="+91 98765 43210"
        />
        <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
          No college email yet? Use any email and add your number — we'll ask for
          a photo of your college ID and tell you when you're in.
        </p>
      </div>

      <motion.button
        type="submit"
        whileTap={{ scale: 0.98 }}
        disabled={sending}
        className="mt-7 flex w-full items-center justify-center gap-2 rounded-full bg-primary py-4 text-sm font-semibold text-ink transition-[filter,opacity] hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-70"
      >
        {sending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Sending code…
          </>
        ) : (
          <>
            Verify <ArrowRight className="h-4 w-4" aria-hidden />
          </>
        )}
      </motion.button>

      {google && (
        <>
          <div className="my-5 flex items-center gap-3" aria-hidden>
            <span className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">or</span>
            <span className="h-px flex-1 bg-border" />
          </div>
          {google}
        </>
      )}

      <div className="mt-auto pt-6">
        <button
          type="button"
          onClick={onLogin}
          className="min-h-11 w-full text-center text-sm text-muted-foreground transition hover:text-foreground"
        >
          Already have an account?{" "}
          <span className="font-semibold text-foreground">Log in</span>
        </button>
        <p className="mt-2 text-center text-[0.77rem] leading-relaxed text-muted-foreground">
          By continuing, you agree to our{" "}
          <Link to={ROUTES.terms} className="underline underline-offset-2 hover:text-foreground">
            Terms of use
          </Link>{" "}
          and{" "}
          <Link to={ROUTES.guidelines} className="underline underline-offset-2 hover:text-foreground">
            Community guidelines
          </Link>
          , and to our{" "}
          <Link to={ROUTES.privacy} className="underline underline-offset-2 hover:text-foreground">
            Privacy notice
          </Link>
          .
        </p>
      </div>
    </form>
  );
}
