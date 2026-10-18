/**
 * The audit trail: who did what, and when.
 *
 * Admin-only (the server answers 403 for other roles). The rows are append-only
 * on the server and hold no private content — no codes, tokens, red flags or
 * message text — so this screen can show them as they are.
 */
import { useCallback, useEffect, useState } from "react";
import { describeError } from "@/services/api";
import type { AuditEntry } from "../adminClient";
import { adminService } from "../adminClient";
import { Empty, Failed, Id, Loading, Panel, Tag } from "../components/Primitives";
import { when } from "../format";

const SCOPES = [
  { id: undefined, label: "Everything" },
  { id: "admin_user", label: "Operators" },
  { id: "user", label: "Accounts" },
  { id: "moderation_case", label: "Cases" },
  { id: "liveness_session", label: "Live checks" },
];

export function AuditTrail() {
  const [scope, setScope] = useState<string | undefined>(undefined);
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRows(null);
    setProblem(null);
    try {
      setRows(await adminService.auditLog({ targetType: scope, limit: 100 }));
    } catch (error) {
      setProblem(describeError(error));
    }
  }, [scope]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Panel
      title="Audit trail"
      description="The most recent 100 recorded actions."
      action={
        <select
          value={scope ?? ""}
          onChange={(event) => setScope(event.target.value || undefined)}
          aria-label="Filter by what was acted on"
          className="rounded-xl bg-background px-2.5 py-1.5 text-xs ring-1 ring-border"
        >
          {SCOPES.map((option) => (
            <option key={option.label} value={option.id ?? ""}>
              {option.label}
            </option>
          ))}
        </select>
      }
    >
      {problem ? (
        <Failed message={problem} onRetry={load} />
      ) : rows === null ? (
        <Loading label="Reading the trail…" />
      ) : rows.length === 0 ? (
        <Empty>Nothing recorded for this filter yet.</Empty>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((row) => {
            const label = row.details?.actor_label;
            return (
              <li key={row.id} className="py-2.5 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs">{row.action}</span>
                  {row.actorAdminId && <Tag>operator</Tag>}
                  <span className="text-[0.7rem] text-muted-foreground">
                    {when(row.createdAt)}
                  </span>
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-[0.7rem] text-muted-foreground">
                  {typeof label === "string" && <span>{label}</span>}
                  {row.targetType && (
                    <span>
                      on {row.targetType}
                      {row.targetId && (
                        <>
                          {" "}
                          <Id value={row.targetId} />
                        </>
                      )}
                    </span>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
