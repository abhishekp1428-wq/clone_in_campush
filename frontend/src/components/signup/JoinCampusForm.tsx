import { motion } from "framer-motion";
import { ArrowRight, Loader2, Mail } from "lucide-react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { TextField } from "@/components/auth/TextField";
import { GoogleIcon } from "@/components/brand/GoogleIcon";

interface JoinCampusFormProps {
  email: string;
  onEmailChange: (email: string) => void;
  onVerify: () => void;
  sending: boolean;
  /** Show the "use your college email" error. */
  error: boolean;
  onGoogle: () => void;
  onLogin: () => void;
}

export function JoinCampusForm({
  email,
  onEmailChange,
  onVerify,
  sending,
  error,
  onGoogle,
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
        Campus Crush is currently for students with a verified college email.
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
                Campus Crush is currently limited to students with a verified
                college email.
              </span>
            </motion.p>
          ) : (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Use your college email to verify your campus membership.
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
            <Loader2 className="h-4 w-4 animate-spin" /> Sending code…
          </>
        ) : (
          <>
            Verify <ArrowRight className="h-4 w-4" aria-hidden />
          </>
        )}
      </motion.button>

      <div className="my-5 flex items-center gap-3" aria-hidden>
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs text-muted-foreground">or</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <button
        type="button"
        onClick={onGoogle}
        className="flex w-full items-center justify-center gap-2.5 rounded-full border border-border bg-card py-4 text-sm font-semibold text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background tap"
      >
        <GoogleIcon className="h-5 w-5" />
        Continue with Google
      </button>

      <div className="mt-auto pt-6">
        <button
          type="button"
          onClick={onLogin}
          className="min-h-11 w-full text-center text-sm text-muted-foreground transition hover:text-foreground"
        >
          Already have an account?{" "}
          <span className="font-semibold text-foreground">Log in</span>
        </button>
        <p className="mt-2 text-center text-[0.7rem] leading-relaxed text-muted-foreground">
          By continuing, you agree to our{" "}
          <Link to={ROUTES.guidelines} className="underline underline-offset-2 hover:text-foreground">
            Community guidelines
          </Link>{" "}
          and{" "}
          <Link to={ROUTES.privacy} className="underline underline-offset-2 hover:text-foreground">
            Privacy notice
          </Link>
          .
        </p>
      </div>
    </form>
  );
}
