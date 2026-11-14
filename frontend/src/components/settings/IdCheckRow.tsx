import { BadgeCheck, Clock, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Row } from "@/components/settings/Row";
import { IdCardStep } from "@/components/signup/IdCardStep";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { InlineError } from "@/components/ui/Feedback";
import { idCheckService } from "@/services";
import { describeError } from "@/services/api";
import type { IdCheck } from "@/services/idcheck/IdCheckService";

const SHOWN = {
  pending: { icon: Clock, sub: "Sent — someone is looking at it" },
  approved: { icon: BadgeCheck, sub: "Checked and confirmed" },
  rejected: { icon: RefreshCw, sub: "" },
} as const;

/**
 * Where the student's college ID stands, and a way back when it was refused.
 *
 * A person reads the card hours after sign-up, so its answer arrives long
 * after that screen is gone. Without somewhere for it to land, a refusal sets
 * a reason nobody ever sees and leaves no way to send another photo.
 */
export function IdCheckRow() {
  const [check, setCheck] = useState<IdCheck | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const ask = useCallback((signal?: AbortSignal) => {
    idCheckService
      .status(signal)
      .then(setCheck)
      .catch((error: unknown) => {
        if (!signal?.aborted) setProblem(describeError(error));
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    ask(controller.signal);
    return () => controller.abort();
  }, [ask]);

  if (problem) {
    return <InlineError title="Couldn't check your college ID." detail={problem} />;
  }
  // Nothing sent yet is nothing to say: every student sends one while signing
  // up, so this is an account from before the card existed.
  if (check === null || check.status === "none") return null;

  const { icon, sub } = SHOWN[check.status];
  const refused = check.status === "rejected";

  return (
    <>
      <Row
        icon={icon}
        label="College ID"
        sub={refused ? check.reason || "We couldn't read it. Send a clearer photo." : sub}
        onClick={refused ? () => setSending(true) : undefined}
      />
      <BottomSheet open={sending} onClose={() => setSending(false)} title="Send another photo">
        <div className="flex min-h-[58vh] flex-col pb-2">
          <IdCardStep
            onDone={() => {
              setSending(false);
              ask();
            }}
          />
        </div>
      </BottomSheet>
    </>
  );
}
