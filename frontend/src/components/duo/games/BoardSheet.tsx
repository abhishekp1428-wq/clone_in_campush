import { Flag } from "lucide-react";
import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { cn } from "@/lib/utils";
import { duoService } from "@/services";
import { describeError } from "@/services/api";
import type { Board, BoardEntry, BoardKind, DuoId } from "@/types";

const TABS: readonly { kind: BoardKind; label: string; afterDark?: boolean }[] = [
  { kind: "together", label: "Together" },
  { kind: "quiz_battle", label: "Quiz" },
  { kind: "word_battle", label: "Words" },
  { kind: "swim_team", label: "Swim", afterDark: true },
  { kind: "egg_race", label: "Egg Race", afterDark: true },
];

const ABOUT: Readonly<Record<BoardKind, string>> = {
  together: "A point for every game you finish together (up to 10 a day), and 2 more for each day in a row.",
  quiz_battle: "Your best Quiz Battle this week: both your scores together.",
  word_battle: "Your best Word Battle this week: both your scores together.",
  swim_team: "Your longest swim together this week.",
  egg_race: "Your fastest Egg Race this week: both your times added.",
};

function scoreText(board: Board, score: number): string {
  if (board.unit === "millimetres") return `${Math.floor(score / 1000)} m`;
  if (board.unit === "milliseconds") return `${(score / 1000).toFixed(1)} s`;
  return `${score}`;
}

/**
 * This week's campus board: couples, best first, by how much they played together
 * or their best game. Your Duo's place shows even when it isn't on the board.
 */
export function BoardSheet({
  open,
  duoId,
  afterDark,
  onClose,
}: {
  open: boolean;
  duoId: DuoId;
  /** Both of you have After dark on: its games' boards show too. */
  afterDark: boolean;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<BoardKind>("together");
  const [board, setBoard] = useState<Board | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [reported, setReported] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setBoard(null);
    setProblem(null);
    duoService.board(duoId, kind, controller.signal).then(
      (loaded) => setBoard(loaded),
      (error: unknown) => {
        if (!controller.signal.aborted) setProblem(describeError(error));
      },
    );
    return () => controller.abort();
  }, [open, duoId, kind]);

  const report = (entry: BoardEntry) => {
    void duoService.reportName(entry.duoId).then(
      () => setReported((was) => new Set(was).add(entry.duoId)),
      (error: unknown) => setProblem(describeError(error)),
    );
  };

  const tabs = TABS.filter((tab) => afterDark || !tab.afterDark);
  return (
    <BottomSheet open={open} onClose={onClose} title="This week's board">
      <div role="tablist" aria-label="Boards" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {tabs.map((tab) => (
          <button
            key={tab.kind}
            type="button"
            role="tab"
            aria-selected={kind === tab.kind}
            onClick={() => setKind(tab.kind)}
            className={cn(
              "min-h-11 shrink-0 rounded-full px-4 font-title text-[0.9375rem] ring-1 ring-inset ring-border",
              kind === tab.kind && "bg-primary text-ink ring-primary",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <p className="mt-3 text-[0.8125rem] leading-snug text-muted-foreground">{ABOUT[kind]}</p>
      {problem && (
        <p role="alert" className="mt-4 text-center text-sm">
          {problem}
        </p>
      )}
      {!board && !problem && <p className="mt-6 text-center text-muted-foreground">Loading the board…</p>}
      {board && (
        <>
          <YourPlace board={board} />
          {board.entries.length === 0 ? (
            <p className="mt-6 text-center text-muted-foreground">Nobody's on this board yet this week.</p>
          ) : (
            <ol className="mt-4 divide-y divide-border">
              {board.entries.map((entry) => (
                <Row key={entry.duoId} board={board} entry={entry} reported={reported.has(entry.duoId)} onReport={report} />
              ))}
            </ol>
          )}
          {board.lastWeek.length > 0 && (
            <section className="mt-6">
              <h3 className="font-title text-[0.9375rem]">Last week's top three</h3>
              <ol className="mt-1 divide-y divide-border">
                {board.lastWeek.map((entry) => (
                  <Row key={entry.duoId} board={board} entry={entry} reported={reported.has(entry.duoId)} onReport={report} />
                ))}
              </ol>
            </section>
          )}
        </>
      )}
    </BottomSheet>
  );
}

function YourPlace({ board }: { board: Board }) {
  const { you } = board;
  const where = you.rank === null ? "No score yet this week." : `You're #${you.rank} with ${scoreText(board, you.score)}.`;
  const why =
    you.missing === "name"
      ? " Name your Duo in its settings to go on the board."
      : you.missing === "hidden"
        ? " Your Duo is off the board: either of you can put it back in settings."
        : "";
  return <p className="mt-4 text-[0.969rem]">{`${where}${why}`}</p>;
}

function Row({
  board,
  entry,
  reported,
  onReport,
}: {
  board: Board;
  entry: BoardEntry;
  reported: boolean;
  onReport: (entry: BoardEntry) => void;
}) {
  return (
    <li className={cn("flex min-h-14 items-center gap-3 py-2", entry.you && "font-semibold text-primary-ink")}>
      <span className="w-8 shrink-0 text-center font-shout text-[1.1rem] tabular-nums">{entry.rank}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{entry.name}</span>
        {entry.people && <span className="block truncate text-[0.8125rem] text-muted-foreground">{entry.people.join(" & ")}</span>}
      </span>
      <span className="shrink-0 tabular-nums">{scoreText(board, entry.score)}</span>
      {!entry.you && (
        <button
          type="button"
          onClick={() => onReport(entry)}
          disabled={reported}
          aria-label={reported ? `Reported ${entry.name}` : `Report the name ${entry.name}`}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground disabled:opacity-40"
        >
          <Flag className="h-4 w-4" aria-hidden />
        </button>
      )}
    </li>
  );
}
