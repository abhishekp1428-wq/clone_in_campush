import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GoogleIcon } from "@/components/brand/GoogleIcon";
import { useStableCallback } from "@/hooks/useStableCallback";
import { cn } from "@/lib/utils";
import { renderGoogleButton } from "@/services/google/googleIdentity";

/** Google's button accepts widths from 200 to 400 px. */
const MIN_WIDTH = 200;
const MAX_WIDTH = 400;

interface GoogleSignInButtonProps {
  clientId: string;
  /** Receives the Google ID token after the student picks an account. */
  onCredential: (credential: string) => void;
}

/**
 * "Continue with Google", rendered by Google Identity Services (Google draws
 * the button and runs the account chooser, so the ID token comes from Google
 * itself). Until Google's script is ready, a placeholder in the app's own
 * style holds the space.
 */
export function GoogleSignInButton({ clientId, onCredential }: GoogleSignInButtonProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const handleCredential = useStableCallback(onCredential);

  useEffect(() => {
    const host = hostRef.current;
    const wrapper = wrapperRef.current;
    if (!host || !wrapper) return;
    let cancelled = false;
    const measured = Math.floor(wrapper.getBoundingClientRect().width);
    const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, measured));
    renderGoogleButton(host, clientId, handleCredential, {
      type: "standard",
      theme: "outline-solid",
      size: "large",
      text: "continue_with",
      shape: "pill",
      logo_alignment: "center",
      width,
    })
      .then(() => {
        if (!cancelled) setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("failed");
      });
    return () => {
      cancelled = true;
      host.replaceChildren();
    };
  }, [clientId, handleCredential]);

  return (
    <div ref={wrapperRef} className="w-full">
      <div
        ref={hostRef}
        className={cn("flex min-h-11 w-full justify-center", state !== "ready" && "hidden")}
      />
      {state === "loading" && (
        <button
          type="button"
          disabled
          aria-busy
          className="flex w-full items-center justify-center gap-2.5 rounded-full border border-border bg-card py-4 text-sm font-semibold text-foreground opacity-80"
        >
          <GoogleIcon className="h-5 w-5" />
          Continue with Google
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
        </button>
      )}
      {state === "failed" && (
        <p
          role="alert"
          className="rounded-xl bg-muted px-3.5 py-2.5 text-center text-xs font-medium text-foreground/80"
        >
          Google sign-in didn't load.
          <span className="mt-0.5 block font-normal text-muted-foreground">
            Sign in with an emailed code, or reload the page to try again.
          </span>
        </p>
      )}
    </div>
  );
}
