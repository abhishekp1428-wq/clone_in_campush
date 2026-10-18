/** Signing in to the operator console: an allow-listed address and its code. */
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { describeError } from "@/services/api";
import type { AdminAccount } from "./adminClient";
import { adminService } from "./adminClient";
import { Button, Field, inputClass } from "./components/Primitives";

export function AdminLogin({ onSignedIn }: { onSignedIn: (account: AdminAccount) => void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      onSignedIn(await adminService.signIn(email.trim(), code.trim()));
    } catch (error) {
      // The server does not say which of the two was wrong, and neither does
      // this: it would tell a guesser which addresses are operators.
      setProblem(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <form onSubmit={submit} className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/12 text-primary">
            <ShieldCheck className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-lg leading-tight">Campus Crush operations</h1>
            <p className="text-xs text-muted-foreground">Moderation and account support</p>
          </div>
        </div>

        <div className="space-y-4 rounded-2xl bg-card p-5 ring-1 ring-border">
          <Field label="Operator address">
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              autoComplete="username"
              className={inputClass}
              placeholder="you@campuscrush.in"
            />
          </Field>
          <Field label="Authenticator code" hint="The 6-digit code from your authenticator app.">
            <input
              type="text"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              className={`${inputClass} font-mono tracking-[0.3em]`}
              placeholder="000000"
            />
          </Field>

          {problem && (
            <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm" role="alert">
              {problem}
            </p>
          )}

          <Button type="submit" busy={busy} className="w-full">
            Sign in
          </Button>
        </div>

        <p className="mt-4 text-center text-[0.7rem] text-muted-foreground">
          Every action in this console is recorded against your account.
        </p>
      </form>
    </main>
  );
}
