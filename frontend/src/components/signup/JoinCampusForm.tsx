import { motion } from "framer-motion";
import { ArrowRight, Loader2, Mail } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { TextField } from "@/components/auth/TextField";
import { InlineError } from "@/components/ui/Feedback";
import { COLLEGE_EMAIL_DOMAIN } from "@/config/campus";

/** A problem shown under the email field. */
export interface FormProblem {
  title: string;
  detail: string;
}

interface JoinCampusFormProps {
  email: string;
  onEmailChange: (email: string) => void;
  onVerify: () => void;
  sending: boolean;
  /** Shown under the field: a refused address, or a sending failure. */
  problem: FormProblem | null;
  /** The "Continue with Google" control, or null when Google sign-in is off. */
  google: ReactNode;
  onLogin: () => void;
}

export function JoinCampusForm({
  email,
  onEmailChange,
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
          label="Email"
          icon={Mail}
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => onEmailChange(e.target.value.toLowerCase())}
          placeholder={`you@${COLLEGE_EMAIL_DOMAIN}`}
          aria-invalid={problem !== null}
        />
        <div className="mt-2.5 min-h-[3.4rem]">
          {problem ? (
            <InlineError title={problem.title} detail={problem.detail} />
          ) : (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Use the address your campus gave you — the one ending in{" "}
              <span className="font-semibold text-foreground">@{COLLEGE_EMAIL_DOMAIN}</span>. We'll
              send a 6-digit code to it.
            </p>
          )}
        </div>
      </div>

      <motion.button
        type="submit"
        whileTap={{ scale: 0.98 }}
        disabled={sending}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-primary py-4 text-sm font-semibold text-ink transition-[filter,opacity] hover:brightness-105 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-70"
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
