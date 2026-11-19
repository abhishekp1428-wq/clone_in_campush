/**
 * The report queue, and deciding a case.
 *
 * Every row, the held content and the outcome come from the server: the console
 * never decides what a case is or whether an action was allowed. `support` can
 * read the queue but the decision controls are not offered, matching the
 * server's own role check (it answers 403 regardless).
 */
import { useCallback, useEffect, useState } from "react";
import { describeError } from "@/services/api";
import type {
  AdminRole,
  CaseStatus,
  ModerationAction,
  ModerationCase,
  ModerationCaseDetail,
} from "../adminClient";
import { adminService, ROLE_ABILITIES } from "../adminClient";
import {
  Button,
  Empty,
  Failed,
  Field,
  Id,
  inputClass,
  Loading,
  Panel,
  Tag,
} from "../components/Primitives";
import { when } from "../format";
import { InlineError } from "@/components/ui/Feedback";

const STATUSES: { id: CaseStatus | "all"; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "closed", label: "Closed" },
  { id: "all", label: "All" },
];

const DECISIONS: { id: ModerationAction; label: string; tone?: "danger" }[] = [
  { id: "dismiss", label: "Dismiss" },
  { id: "warn", label: "Warn" },
  { id: "remove_content", label: "Remove content" },
  { id: "suspend", label: "Suspend", tone: "danger" },
  { id: "ban", label: "Ban", tone: "danger" },
];

interface HeldPhoto {
  id: string;
  url: string | null;
}

/** A profile case's photos, as the server listed them in its held content. */
function heldPhotos(held: Record<string, unknown>): HeldPhoto[] {
  const listed = held.photos;
  if (!Array.isArray(listed)) return [];
  return listed.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const { id, url } = item as { id?: unknown; url?: unknown };
    return typeof id === "string" ? [{ id, url: typeof url === "string" ? url : null }] : [];
  });
}

export function CaseQueue({ role }: { role: AdminRole }) {
  const [status, setStatus] = useState<CaseStatus | "all">("open");
  const [cases, setCases] = useState<ModerationCase[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [openCase, setOpenCase] = useState<string | null>(null);

  const load = useCallback(async () => {
    setCases(null);
    setProblem(null);
    try {
      setCases(await adminService.cases(status === "all" ? {} : { status }));
    } catch (error) {
      setProblem(describeError(error));
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <Panel
        title="Report queue"
        description="Cases opened by students' reports, newest first."
        action={
          <div className="flex gap-1 rounded-xl bg-background p-1 ring-1 ring-border">
            {STATUSES.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setStatus(option.id)}
                aria-pressed={status === option.id}
                className={`rounded-lg px-2.5 py-1 text-xs transition ${
                  status === option.id ? "bg-card font-medium ring-1 ring-border" : ""
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        }
      >
        {problem ? (
          <Failed message={problem} onRetry={load} />
        ) : cases === null ? (
          <Loading label="Reading the queue…" />
        ) : cases.length === 0 ? (
          <Empty>
            {status === "open"
              ? "Nothing is waiting. Reports appear here as students send them."
              : "No cases match this filter."}
          </Empty>
        ) : (
          <ul className="divide-y divide-border">
            {cases.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium capitalize">{item.subjectType}</span>
                    <Tag tone={item.status === "open" ? "open" : "closed"}>{item.status}</Tag>
                    <span className="text-xs text-muted-foreground">
                      {item.reportCount} {item.reportCount === 1 ? "report" : "reports"}
                    </span>
                    {item.resolution && <Tag>{item.resolution.replace(/_/g, " ")}</Tag>}
                  </p>
                  <p className="mt-1 text-[0.7rem] text-muted-foreground">
                    opened {when(item.createdAt)} · <Id value={item.id} />
                  </p>
                </div>
                <Button variant="quiet" onClick={() => setOpenCase(item.id)}>
                  Open
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {openCase && (
        <CaseDetail
          caseId={openCase}
          role={role}
          onClose={() => setOpenCase(null)}
          onDecided={() => {
            setOpenCase(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

function CaseDetail({
  caseId,
  role,
  onClose,
  onDecided,
}: {
  caseId: string;
  role: AdminRole;
  onClose: () => void;
  onDecided: () => void;
}) {
  const [detail, setDetail] = useState<ModerationCaseDetail | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [action, setAction] = useState<ModerationAction>("dismiss");
  const [reason, setReason] = useState("");
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const load = useCallback(async () => {
    setDetail(null);
    setProblem(null);
    try {
      setDetail(await adminService.case(caseId));
    } catch (error) {
      setProblem(describeError(error));
    }
  }, [caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setRefused(null);
    try {
      // A message or post case is about one thing, which the server removes;
      // a profile case is about a person, so the photo to remove is named.
      const contentRef =
        action === "remove_content" && photoId !== null ? `photo:${photoId}` : undefined;
      await adminService.decide(caseId, { action, reason: reason.trim(), contentRef });
      onDecided();
    } catch (error) {
      setRefused(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const held = detail?.heldContent ?? {};
  const subject = detail?.case.subjectType;
  const photos = subject === "profile" ? heldPhotos(held) : [];
  // Shown as pictures below, not as their signed addresses.
  const heldText = Object.fromEntries(Object.entries(held).filter(([key]) => key !== "photos"));
  const hasHeld = Object.keys(heldText).length > 0;
  // A Duo case can't name one of its messages from here, so removing content
  // isn't offered for it; a profile case needs one of its photos chosen.
  const decisions = DECISIONS.filter(
    (option) => option.id !== "remove_content" || subject !== "duo",
  );
  const needsPhoto = action === "remove_content" && subject === "profile" && photoId === null;

  return (
    <Panel
      title="Case"
      description="Opening held content is recorded against your account."
      action={
        <Button variant="quiet" onClick={onClose}>
          Close
        </Button>
      }
    >
      {problem ? (
        <Failed message={problem} onRetry={load} />
      ) : detail === null ? (
        <Loading label="Reading the case…" />
      ) : (
        <div className="space-y-5">
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            {[
              ["Subject", detail.case.subjectType],
              ["Status", detail.case.status],
              ["Reports", String(detail.case.reportCount)],
              ["Opened", when(detail.case.createdAt)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-[0.7rem] text-muted-foreground">{label}</dt>
                <dd className="mt-0.5 capitalize">{value}</dd>
              </div>
            ))}
          </dl>

          <div>
            <h3 className="mb-2 text-xs font-medium text-muted-foreground">
              What was reported
            </h3>
            {detail.reports.length === 0 ? (
              <Empty>No report details are attached.</Empty>
            ) : (
              <ul className="space-y-2">
                {detail.reports.map((report) => (
                  <li key={report.id} className="rounded-xl bg-background p-3 text-sm">
                    <p className="flex items-center gap-2">
                      <Tag tone="danger">{report.reason.replace(/_/g, " ")}</Tag>
                      <span className="text-[0.7rem] text-muted-foreground">
                        {when(report.createdAt)}
                      </span>
                    </p>
                    {report.detail && <p className="mt-1.5">{report.detail}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {hasHeld && (
            <div>
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">Held content</h3>
              <pre className="overflow-x-auto rounded-xl bg-background p-3 text-xs">
                {JSON.stringify(heldText, null, 2)}
              </pre>
            </div>
          )}

          {photos.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">
                Their photos
              </h3>
              <ul className="grid grid-cols-3 gap-2">
                {photos.map((photo) => (
                  <li key={photo.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setAction("remove_content");
                        setPhotoId(photo.id === photoId ? null : photo.id);
                      }}
                      aria-pressed={photo.id === photoId}
                      className={`block w-full overflow-hidden rounded-xl ring-2 transition ${
                        photo.id === photoId ? "ring-destructive" : "ring-transparent"
                      }`}
                    >
                      {photo.url ? (
                        <img
                          src={photo.url}
                          alt="One of the reported student's photos"
                          className="aspect-[3/4] w-full object-cover"
                        />
                      ) : (
                        <span className="flex aspect-[3/4] items-center justify-center bg-muted text-xs text-muted-foreground">
                          Not ready
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-[0.7rem] text-muted-foreground">
                Choose a photo to remove it with this decision.
              </p>
            </div>
          )}

          {ROLE_ABILITIES[role].decide ? (
            detail.case.status === "closed" ? (
              <p className="rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground">
                This case is closed. A new report on the same subject opens another.
              </p>
            ) : (
              <form onSubmit={decide} className="space-y-3 border-t border-border pt-4">
                <Field label="Decision">
                  <div className="flex flex-wrap gap-1.5">
                    {decisions.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setAction(option.id)}
                        aria-pressed={action === option.id}
                        className={`rounded-xl px-3 py-1.5 text-xs transition ring-1 ${
                          action === option.id
                            ? "bg-primary text-primary-foreground ring-primary"
                            : "bg-card ring-border hover:bg-background"
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field
                  label="Reason"
                  hint="Recorded with the action. At least 3 characters."
                >
                  <textarea
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    required
                    minLength={3}
                    maxLength={500}
                    rows={2}
                    className={inputClass}
                    placeholder="What you found, and why this decision."
                  />
                </Field>
                {needsPhoto && (
                  <p className="text-sm text-muted-foreground">
                    Choose which of their photos to remove, above.
                  </p>
                )}
                {refused && (
                  <InlineError title="That was refused." detail={refused} />
                )}
                <Button
                  type="submit"
                  busy={busy}
                  disabled={needsPhoto}
                  variant={
                    DECISIONS.find((d) => d.id === action)?.tone === "danger"
                      ? "danger"
                      : "primary"
                  }
                >
                  Apply decision
                </Button>
              </form>
            )
          ) : (
            <p className="rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground">
              Your role can read this case. A moderator decides it.
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}
