import { ArrowLeft, Copy, Gift, Loader2, MessageCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ROUTES } from "@/app/routes";
import { InlineError, PageError } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { inviteMessage, redeemProblem, whatsAppLink } from "@/lib/invite";
import { formatResetDay } from "@/lib/likeQuota";
import { describeError } from "@/services/api";
import { engagementService } from "@/services";
import type { InviteSummary } from "@/services/engagement/EngagementService";
import { useApp } from "@/state/useApp";

/**
 * Inviting friends: the student's code, how to send it, and what it pays.
 * Every amount on this screen comes from the server, which is what pays it.
 */
export default function Invite() {
  const back = useBackNavigation(ROUTES.profile);
  const { toast } = useToast();
  const { refreshQuota } = useApp();
  const [invite, setInvite] = useState<InviteSummary | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const load = useCallback(() => {
    setProblem(null);
    engagementService.invite().then(setInvite, (error: unknown) => setProblem(describeError(error)));
  }, []);
  useEffect(load, [load]);

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${what} copied` });
    } catch {
      toast({ title: "Couldn't copy", description: "Press and hold to select it instead." });
    }
  };

  const redeem = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setRefused(null);
    try {
      const bonus = await engagementService.redeem(code);
      toast({ title: `+${bonus} swaps`, description: "Your friend gets theirs too." });
      setCode("");
      refreshQuota();
      load();
    } catch (error) {
      setRefused(redeemProblem(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-app bg-background">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-background/[0.97] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <button
          type="button"
          onClick={back}
          aria-label="Back"
          className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-card"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-title text-lg">Invite friends</h1>
      </div>

      <div className="mx-auto max-w-md px-4 py-5">
        {problem ? (
          <PageError message={problem} onRetry={load} />
        ) : invite === null ? (
          <p className="py-14 text-center text-sm text-muted-foreground" role="status">
            Getting your code…
          </p>
        ) : (
          <>
            <div className="rounded-2xl bg-card p-5 text-center ring-1 ring-border">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Your code
              </p>
              <p className="mt-2 font-mono text-[2.4rem] font-semibold leading-none tracking-[0.18em] [overflow-wrap:anywhere]">
                {invite.code}
              </p>
              <div className="mt-5 grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2">
                <a
                  href={whatsAppLink(inviteMessage(invite))}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-ink tap"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" aria-hidden />
                  Send on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => void copy(inviteMessage(invite), "Invite")}
                  className="flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ring-border transition hover:bg-muted tap"
                >
                  <Copy className="h-4 w-4 shrink-0" aria-hidden />
                  Copy invite
                </button>
              </div>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-3 text-center">
              <div className="rounded-2xl bg-card px-3 py-3 ring-1 ring-border">
                <dt className="text-xs text-muted-foreground">Friends joined</dt>
                <dd className="mt-1 font-display text-2xl leading-none">{invite.friendsJoined}</dd>
              </div>
              <div className="rounded-2xl bg-card px-3 py-3 ring-1 ring-border">
                <dt className="text-xs text-muted-foreground">Swaps earned</dt>
                <dd className="mt-1 font-display text-2xl leading-none">{invite.swapsEarned}</dd>
              </div>
            </dl>

            <h2 className="mt-7 font-title text-base">How it works</h2>
            <ul className="mt-3 space-y-3 text-sm">
              {[
                `A friend signs up and enters your code: you both get ${invite.joinBonus} swaps.`,
                `Their first Crush: you get ${invite.crushBonus} more. Their first Crush+: ${invite.crushPlusBonus} more.`,
                `Up to ${invite.monthlyLimit} friends a month. Bonus swaps never expire, and they're used after your plan's own.`,
              ].map((line) => (
                <li key={line} className="flex items-start gap-3">
                  <Gift className="mt-0.5 h-4 w-4 shrink-0 text-primary-ink" aria-hidden />
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            {invite.redeemUntil !== null && (
              <form onSubmit={redeem} className="mt-8">
                <label htmlFor="friend-code" className="font-title text-base">
                  Got a code from a friend?
                </label>
                <p className="mt-1 text-xs text-muted-foreground">
                  Enter it by {formatResetDay(invite.redeemUntil)} and you both get{" "}
                  {invite.joinBonus} swaps.
                </p>
                <div className="mt-3 flex gap-2">
                  <input
                    id="friend-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 12))}
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="ABC234"
                    className="min-h-12 min-w-0 flex-1 rounded-2xl bg-card px-4 font-mono text-base tracking-[0.15em] ring-1 ring-border focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  <button
                    type="submit"
                    disabled={busy || code.trim().length === 0}
                    className="flex min-h-12 shrink-0 items-center gap-2 rounded-2xl bg-foreground px-5 text-sm font-semibold text-background transition disabled:opacity-50 tap"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                    Apply
                  </button>
                </div>
                {refused && <InlineError title="That code didn't work." detail={refused} className="mt-3" />}
              </form>
            )}
          </>
        )}
        <div className="h-6" />
      </div>
    </div>
  );
}
