import { useCallback, useEffect, useRef, useState } from "react";
import { useOneAtATime } from "./gameHooks";
import type { RunHandle } from "./useRun";
import type { ActivityAnswer, ActivityKind, Participant, TurnMove } from "@/types";

type TurnRun = { id: string; moves: readonly TurnMove[]; turn: Participant | null };
type Answer<K extends ActivityKind> = RunHandle<K>["answer"];

interface Selection {
  key: string;
  at: number;
}

interface Latest {
  id: string;
  move: TurnMove;
}

export function useTurnMove<K extends ActivityKind>(
  run: TurnRun | undefined,
  answer: Answer<K>,
): {
  picked: number | null;
  pick(at: number): void;
  tap(at: number): Promise<boolean>;
  play(): Promise<boolean>;
  latest: TurnMove | null;
} {
  const once = useOneAtATime();
  const [selection, setSelection] = useState<Selection | null>(null);
  const selectionRef = useRef<Selection | null>(null);
  const [latestState, setLatestState] = useState<Latest | null>(null);
  const previous = useRef<{ id: string; count: number } | null>(
    run ? { id: run.id, count: run.moves.length } : null,
  );
  const key = run ? `${run.id}:${run.moves.length}` : null;
  const picked = key !== null && run?.turn === "me" && selection?.key === key ? selection.at : null;

  useEffect(() => {
    if (!run) {
      previous.current = null;
      setLatestState(null);
      return;
    }
    const before = previous.current;
    if (!before || before.id !== run.id) {
      previous.current = { id: run.id, count: run.moves.length };
      setLatestState(null);
      return;
    }
    if (run.moves.length > before.count) {
      const move = run.moves[run.moves.length - 1];
      if (move) setLatestState({ id: run.id, move });
    }
    previous.current = { id: run.id, count: run.moves.length };
  }, [run]);

  const pick = useCallback(
    (at: number) => {
      if (!run || run.turn !== "me") return;
      const next = { key: `${run.id}:${run.moves.length}`, at };
      selectionRef.current = next;
      setSelection(next);
    },
    [run],
  );

  const play = useCallback(async (): Promise<boolean> => {
    if (!run || run.turn !== "me") return false;
    const currentKey = `${run.id}:${run.moves.length}`;
    const current = selectionRef.current;
    if (!current || current.key !== currentKey) return false;
    let landed = false;
    await once(async () => {
      const next = await answer(`m${run.moves.length + 1}`, {
        type: "move",
        at: current.at,
      } satisfies ActivityAnswer);
      landed = next !== null;
    });
    return landed;
  }, [answer, once, run]);

  const tap = useCallback(
    async (at: number): Promise<boolean> => {
      if (!run || run.turn !== "me") return false;
      const currentKey = `${run.id}:${run.moves.length}`;
      const current = selectionRef.current;
      if (!current || current.key !== currentKey || current.at !== at) {
        pick(at);
        return false;
      }
      return play();
    },
    [pick, play, run],
  );

  return {
    picked,
    pick,
    tap,
    play,
    latest: run && latestState?.id === run.id ? latestState.move : null,
  };
}

export function useSteppedAway(live: boolean, runId: string | undefined): boolean {
  const [left, setLeft] = useState(false);
  const previous = useRef({ live, runId });

  useEffect(() => {
    const before = previous.current;
    if (before.runId !== runId) {
      previous.current = { live, runId };
      setLeft(false);
      return;
    }
    if (live) {
      previous.current = { live: true, runId };
      setLeft(false);
      return;
    }
    previous.current = { live: false, runId };
    if (before.live) setLeft(true);
  }, [live, runId]);

  return left;
}
