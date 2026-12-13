import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatShortDate } from "@/lib/date";
import { whenSettled } from "@/lib/idle";
import { describeError, isApiError } from "@/services/api";
import type { PlanLimit } from "./ActivityShell";
import { useApp } from "@/state/useApp";
import type { ActivityAnswer, ActivityKind, Duo, DuoActivityRun } from "@/types";
import { answered } from "./answered";
import type { UnseenFinish } from "./types";

/** The run type of `K`: one run type can cover two kinds (an After Dark pack and its public pack). */
type RunWith<R, K> = R extends { kind: infer RK } ? (K extends RK ? R : never) : never;
export type RunOf<K extends ActivityKind> = K extends ActivityKind ? RunWith<DuoActivityRun, K> : never;

function isKind<K extends ActivityKind>(kind: K) {
  return (run: DuoActivityRun): run is RunOf<K> => run.kind === kind;
}

export interface RunHandle<K extends ActivityKind> {
  /** The run as the viewer may see it; undefined until the server has answered. */
  run: RunOf<K> | undefined;
  /** What went wrong with the last call, in plain words. */
  error: string | null;
  /** The last call failed for the words in it (contact details, on Free): changed, they can go in. */
  refused: boolean;
  /** The plan's allowance ran out: not an error to retry, but an offer to upgrade. */
  limit: PlanLimit | null;
  /** A call is on its way. */
  busy: boolean;
  /** Seals one answer. A failed answer sent again never counts twice. */
  answer(roundKey: string, value: ActivityAnswer, runId?: string): Promise<RunOf<K> | null>;
  /** Runs one more call (a reveal, a plan saved…) with the same busy and error handling. */
  act(call: (runId: string) => Promise<DuoActivityRun>): Promise<RunOf<K> | null>;
  /** Ends the game early (it won't count). Gives back the ended run, or null if it couldn't. */
  end(): Promise<RunOf<K> | null>;
  /** Reads this run again from the server; starts nothing. Gives back the run, or null if it couldn't. */
  refresh(): Promise<RunOf<K> | null>;
  /** Starts again: after a finished run, the next one (new questions); after an error, a retry. */
  restart(): void;
  /** The screen starts the run itself (`start: false`): starts or resumes it now. */
  begin(): Promise<RunOf<K> | null>;
}

/** The server's 402 for a spent allowance, in its own words. */
function planLimitOf(failure: unknown): PlanLimit | null {
  if (!isApiError(failure) || failure.code !== "feature_limit_reached") return null;
  return { title: failure.message, detail: failure.detail ?? "" };
}

/**
 * The Duo's run of `kind` for an activity screen. Unless `start` is false, the
 * run is started (or the Duo's open one resumed) on the server as the screen
 * opens; the server picks the questions. It stays current with what the server
 * sends (the other person answering, a reveal). Given an `unseen` finish,
 * it shows that finished run and starts nothing; restart is its Rematch.
 */
export function useRun<K extends ActivityKind>(
  duo: Duo,
  kind: K,
  { start = true, unseen }: { start?: boolean; unseen?: UnseenFinish } = {},
): RunHandle<K> {
  const { startActivity, answerActivity, endActivity, refreshActivity, syncDuo } = useApp();
  // After dark switched off by the other person: the server refuses, and the Duo
  // read again turns the page to "After dark is off in this Duo." at once.
  const offNow = useCallback(
    (failure: unknown) => {
      if (isApiError(failure) && failure.code === "after_dark_off") void syncDuo(duo.id).catch(() => undefined);
    },
    [syncDuo, duo.id],
  );
  const showing = unseen?.runId ?? null;
  const onAgain = unseen?.onAgain;
  const [runId, setRunId] = useState<string | null>(showing);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const [limit, setLimit] = useState<PlanLimit | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The answer on its way: sent again (after a failure) under the same command id.
  const pending = useRef<{ key: string; commandId: string } | null>(null);
  const refreshFailure = useRef<string | null>(null);
  // The answer whose call failed: its error stands until the run shows the
  // answer landed after all.
  const [lost, setLost] = useState<{ runId: string; roundKey: string } | null>(null);
  const matches = useMemo(() => isKind(kind), [kind]);

  // A finish words its day on the stub, and the first date format a page makes
  // is costly (most of the finish's render, at 4x CPU): make it once the screen
  // has settled, not in the frame the game ends.
  useEffect(() => whenSettled(() => void formatShortDate(0)), []);

  useEffect(() => {
    if (!start || showing !== null) return;
    let current = true;
    startActivity(duo.id, kind).then(
      (run) => {
        if (!current) return;
        setRunId(run.id);
        setError(null);
      },
      (failure: unknown) => {
        if (!current) return;
        offNow(failure);
        setError(describeError(failure));
        setLimit(planLimitOf(failure));
      },
    );
    return () => {
      current = false;
    };
  }, [duo.id, kind, start, showing, attempt, startActivity, offNow]);

  const run = duo.runs.find((candidate): candidate is RunOf<K> => candidate.id === runId && matches(candidate));

  // The run showing the lost answer in (a live event, a later response, or the
  // copy it was sent against already): its error is stale, and the next try is
  // a new answer, under a new command id.
  const lostRun = lost ? duo.runs.find((candidate) => candidate.id === lost.runId) : undefined;
  useEffect(() => {
    if (!lost || !lostRun || !answered(lostRun, lost.roundKey)) return;
    setLost(null);
    setError(null);
    setLimit(null);
    pending.current = null;
  }, [lost, lostRun]);

  /** One call with the busy and error handling: the run it gave back, or null if it failed. */
  const send = useCallback(async (call: () => Promise<DuoActivityRun>): Promise<DuoActivityRun | null> => {
    refreshFailure.current = null;
    setBusy(true);
    setError(null);
    setRefused(false);
    setLost(null);
    try {
      const next = await call();
      setRunId(next.id);
      return next;
    } catch (failure) {
      offNow(failure);
      setError(describeError(failure));
      setRefused(isApiError(failure) && failure.code === "contact_details_refused");
      setLimit(planLimitOf(failure));
      return null;
    } finally {
      setBusy(false);
    }
  }, [offNow]);

  const guarded = useCallback(
    async (call: () => Promise<DuoActivityRun>): Promise<RunOf<K> | null> => {
      const next = await send(call);
      return next && matches(next) ? next : null;
    },
    [send, matches],
  );

  const begin = useCallback(
    () => guarded(() => startActivity(duo.id, kind)),
    [guarded, startActivity, duo.id, kind],
  );

  const answer = useCallback(
    async (roundKey: string, value: ActivityAnswer, target?: string): Promise<RunOf<K> | null> => {
      const id = target ?? runId;
      if (!id) return null;
      const key = `${id}:${roundKey}:${JSON.stringify(value)}`;
      if (pending.current?.key !== key) pending.current = { key, commandId: crypto.randomUUID() };
      const commandId = pending.current.commandId;
      const next = await send(async () => {
        try {
          return await answerActivity(duo.id, id, roundKey, value, commandId);
        } catch (failure) {
          // It was sealed already (a retry whose first try got through): show this
          // run as it stands. Never start one: if that answer finished the game,
          // a start would open the next.
          if (isApiError(failure) && failure.code === "already_answered") {
            return refreshActivity(duo.id, id);
          }
          throw failure;
        }
      });
      if (!next) {
        setLost({ runId: id, roundKey });
        return null;
      }
      pending.current = null;
      return matches(next) ? next : null;
    },
    [runId, send, matches, answerActivity, refreshActivity, duo.id],
  );

  const act = useCallback(
    (call: (id: string) => Promise<DuoActivityRun>) =>
      runId ? guarded(() => call(runId)) : Promise.resolve(null),
    [runId, guarded],
  );

  const end = useCallback(
    () => act((id) => endActivity(duo.id, id)),
    [act, endActivity, duo.id],
  );

  // A quiet read of the run on screen (a drawing's strokes, say). It never
  // touches a failed answer's error or its command: that answer still hasn't
  // gone in until the run shows it (the effect above clears it then). Its own
  // failure is said only when no failed answer is being shown.
  const refresh = useCallback(async (): Promise<RunOf<K> | null> => {
    if (!runId) return null;
    try {
      const next = await refreshActivity(duo.id, runId);
      if (refreshFailure.current === runId) {
        refreshFailure.current = null;
        if (!lost) setError(null);
      }
      return matches(next) ? next : null;
    } catch (failure) {
      offNow(failure);
      if (!lost) {
        refreshFailure.current = runId;
        setError(describeError(failure));
      }
      return null;
    }
  }, [runId, refreshActivity, duo.id, matches, lost, offNow]);

  const restart = useCallback(() => {
    if (onAgain) {
      onAgain();
      return;
    }
    setRunId(null);
    setError(null);
    setLimit(null);
    setLost(null);
    refreshFailure.current = null;
    setAttempt((count) => count + 1);
  }, [onAgain]);

  return { run, error, refused, limit, busy, answer, act, end, refresh, restart, begin };
}
