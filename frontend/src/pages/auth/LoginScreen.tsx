import { AnimatePresence, motion } from "framer-motion";
import { Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { AuthShell } from "@/components/auth/AuthShell";
import { TextField } from "@/components/auth/TextField";
import { useApp } from "@/state/useApp";

export default function LoginScreen() {
  const navigate = useNavigate();
  const { loginAccount } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // noValidate: the screen shows its own errors instead of the browser's bubbles.
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) {
      setError("Enter your email and password to continue.");
      return;
    }
    setError("");
    setBusy(true);
    // Checked against the accounts stored on this device.
    const account = await loginAccount(email, password);
    setBusy(false);
    if (!account) {
      setError("No account found with those details — sign up first.");
      return;
    }
    navigate(account.profile ? ROUTES.discover : ROUTES.onboarding, {
      replace: true,
    });
  };

  return (
    <AuthShell onBack={() => navigate(ROUTES.welcome)}>
      <motion.form
        noValidate
        onSubmit={(event) => void submit(event)}
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }}
      >
        <h1 className="font-display text-3xl leading-tight">Welcome back</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Login and we'll bring everything right back to you.
        </p>

        <div className="mt-7 space-y-4">
          <TextField
            label="Email"
            icon={Mail}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@campus.edu"
          />
          <TextField
            label="Password"
            icon={Lock}
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Your password"
            right={
              <button
                type="button"
                onClick={() => setShowPassword((shown) => !shown)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="text-muted-foreground transition hover:text-foreground"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            }
          />
        </div>

        <AnimatePresence>
          {error && (
            <motion.p
              key={error}
              initial={{ opacity: 0, x: 0 }}
              animate={{ opacity: 1, x: [0, -7, 7, -4, 4, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4 }}
              role="alert"
              className="mt-3 rounded-xl bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>

        <motion.button
          type="submit"
          whileTap={{ scale: 0.98 }}
          disabled={busy}
          className="mt-7 flex w-full items-center justify-center gap-2 rounded-full bg-foreground py-4 text-sm font-semibold text-background transition-opacity disabled:opacity-70"
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Verifying…
            </>
          ) : (
            "Login"
          )}
        </motion.button>

        <button
          type="button"
          onClick={() => navigate(ROUTES.signup)}
          className="mt-5 w-full text-center text-sm text-muted-foreground transition hover:text-foreground"
        >
          Don't have an account?{" "}
          <span className="font-semibold text-foreground">Sign Up</span>
        </button>
      </motion.form>
    </AuthShell>
  );
}
