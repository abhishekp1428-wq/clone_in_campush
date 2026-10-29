/**
 * College IDs and library cards waiting to be checked.
 *
 * This is the only screen in the product that shows one of these photographs,
 * and only while the decision is outstanding — approving or refusing deletes
 * the image. A card carries a name and a roll number, so look, decide, and it
 * is gone.
 */
import { useCallback, useEffect, useState } from "react";
import { InlineError } from "@/components/ui/Feedback";
import { describeError } from "@/services/api";
import type { AdminRole, IdCheckReview } from "../adminClient";
import { adminService, ROLE_ABILITIES } from "../adminClient";
import { Button, Field, inputClass, Loading, Panel } from "../components/Primitives";
import { when } from "../format";

const KIND_LABEL: Readonly<Record<IdCheckReview["kind"], string>> = {
  college_id: "College ID",
  library_card: "Library card",
};

export function IdChecks({ role }: { role: AdminRole }) {
  const [items, setItems] = useState<IdCheckReview[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refusing, setRefusing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const mayDecide = ROLE_ABILITIES[role].decide;

  const load = useCallback(async () => {
    setProblem(null);
    try {
      setItems(await adminService.idChecks());
    } catch (error) {
      setProblem(describeError(error));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (id: string, approve: boolean) => {
    setBusy(id);
    setProblem(null);
    try {
      await adminService.decideIdCheck(id, approve, approve ? "" : reason.trim());
      setRefusing(null);
      setReason("");
      await load();
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setBusy(null);
    }
  };

  if (items === null && problem === null) return <Loading label="Reading the queue…" />;

  return (
    <div className="space-y-5">
      {problem && <InlineError title="That didn't work." detail={problem} />}

      {items !== null && items.length === 0 && (
        <Panel title="Nothing waiting" description="Every card has been answered.">
          <Button onClick={() => void load()} variant="quiet">
            Check again
          </Button>
        </Panel>
      )}

      {(items ?? []).map((check) => (
        <Panel
          key={check.id}
          title={check.studentName ?? "A student"}
          description={`${KIND_LABEL[check.kind]} · ${check.collegeName ?? "unknown college"} · sent ${when(check.submittedAt)}`}
        >
          {check.photoUrl ? (
            <img
              src={check.photoUrl}
              alt={`${KIND_LABEL[check.kind]} sent for checking`}
              className="max-h-[22rem] w-full rounded-xl object-contain ring-1 ring-border"
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              The photo is already gone, so this one has been answered.
            </p>
          )}

          {refusing === check.id ? (
            <div className="mt-4 space-y-3">
              <Field
                label="What was wrong?"
                hint="The student sees this, so say what to do differently."
              >
                <textarea
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  rows={2}
                  maxLength={200}
                  className={inputClass}
                  placeholder="e.g. The photo is too blurry to read the name."
                />
              </Field>
              <div className="flex gap-2">
                <Button
                  variant="danger"
                  busy={busy === check.id}
                  onClick={() => void decide(check.id, false)}
                >
                  Refuse it
                </Button>
                <Button variant="quiet" onClick={() => setRefusing(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                busy={busy === check.id}
                disabled={!mayDecide}
                title={mayDecide ? undefined : "Your role cannot do this"}
                onClick={() => void decide(check.id, true)}
              >
                Approve
              </Button>
              <Button
                variant="quiet"
                disabled={!mayDecide}
                onClick={() => {
                  setReason("");
                  setRefusing(check.id);
                }}
              >
                Refuse
              </Button>
            </div>
          )}
          <p className="mt-3 text-[0.7rem] text-muted-foreground">
            Deciding deletes the photograph. It is kept only until then.
          </p>
        </Panel>
      ))}
    </div>
  );
}
