/**
 * The operator console.
 *
 * Reached at /admin and gated by its own credential: an allow-listed operator
 * account with a code from its authenticator, held in a short-idle httpOnly
 * session that is separate from any student's. Until the server says who is
 * signed in, nothing but the sign-in screen is rendered — the sections show
 * only what the API returns, so an operator never reads a number this page
 * made up.
 */
import { Loader2, LogOut, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { describeError } from "@/services/api";
import type { AdminAccount } from "./adminClient";
import { adminService, ROLE_ABILITIES } from "./adminClient";
import { AdminLogin } from "./AdminLogin";
import { isGateRefusal } from "./refusal";
import { Button } from "./components/Primitives";
import { Accounts } from "./sections/Accounts";
import { AuditTrail } from "./sections/AuditTrail";
import { CaseQueue } from "./sections/CaseQueue";
import { IdChecks } from "./sections/IdChecks";

type Section = "queue" | "idChecks" | "accounts" | "audit";

const ROLE_LABEL: Record<string, string> = {
  support: "Support",
  moderator: "Moderator",
  admin: "Administrator",
};

export default function AdminPortal() {
  const [account, setAccount] = useState<AdminAccount | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed" | "private">("loading");
  const [problem, setProblem] = useState<string | null>(null);
  const [section, setSection] = useState<Section>("queue");

  const restore = useCallback(async (signal?: AbortSignal) => {
    setState("loading");
    setProblem(null);
    try {
      setAccount(await adminService.current(signal));
      setState("ready");
    } catch (error) {
      if (signal?.aborted) return;
      // Whoever cancelled the browser's password prompt gets nothing of the
      // console: no sign-in form, nothing to retry.
      if (isGateRefusal(error)) {
        setState("private");
        return;
      }
      setProblem(describeError(error));
      setState("failed");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void restore(controller.signal);
    return () => controller.abort();
  }, [restore]);

  if (state === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background">
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Checking your console session…
        </p>
      </main>
    );
  }

  if (state === "private") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <p className="text-center text-sm text-muted-foreground">This page is private.</p>
      </main>
    );
  }

  if (state === "failed") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-2xl bg-card p-5 text-center ring-1 ring-border">
          <p className="text-sm" role="alert">
            {problem}
          </p>
          <Button variant="quiet" className="mt-4" onClick={() => void restore()}>
            Try again
          </Button>
        </div>
      </main>
    );
  }

  if (account === null) {
    return <AdminLogin onSignedIn={setAccount} />;
  }

  const sections: { id: Section; label: string; shown: boolean }[] = [
    { id: "queue", label: "Report queue", shown: ROLE_ABILITIES[account.role].readQueue },
    { id: "idChecks", label: "ID checks", shown: ROLE_ABILITIES[account.role].readQueue },
    { id: "accounts", label: "Accounts", shown: true },
    // The trail is the administrator's own oversight tool.
    { id: "audit", label: "Audit trail", shown: account.role === "admin" },
  ];
  // "Accounts" is shown to every role, so there is always at least one section.
  const visible = sections.filter((item) => item.shown);
  const active = visible.some((item) => item.id === section) ? section : "accounts";

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/12 text-primary">
            <ShieldCheck className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-sm leading-tight">Campus Crush operations</h1>
            <p className="truncate text-[0.7rem] text-muted-foreground">
              {account.email} · {ROLE_LABEL[account.role] ?? account.role}
            </p>
          </div>
          <Button
            variant="quiet"
            onClick={async () => {
              try {
                await adminService.signOut();
              } finally {
                setAccount(null);
              }
            }}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden />
            Sign out
          </Button>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 px-4 pb-2" aria-label="Console sections">
          {visible.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              aria-current={active === item.id ? "page" : undefined}
              className={`rounded-xl px-3 py-1.5 text-sm transition ${
                active === item.id
                  ? "bg-background font-medium ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5">
        {active === "queue" && <CaseQueue role={account.role} />}
        {active === "idChecks" && <IdChecks role={account.role} />}
        {active === "accounts" && <Accounts role={account.role} />}
        {active === "audit" && <AuditTrail />}
      </main>
    </div>
  );
}
