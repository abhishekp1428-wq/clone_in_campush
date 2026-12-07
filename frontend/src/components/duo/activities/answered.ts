import type { DuoActivityRun } from "@/types";

/** `r3` → 3, `r3-open` → 3 with `suffix` "-open"; null for any other key. */
function roundNumber(roundKey: string, prefix: string, suffix = ""): number | null {
  const match = new RegExp(`^${prefix}(\\d+)${suffix}$`).exec(roundKey);
  return match ? Number(match[1]) : null;
}

/**
 * Whether the server's run shows the viewer's answer under `roundKey` (the key
 * the screen sent it with) as landed: kept, revealed, or the run moved past it.
 * useRun asks this of each copy of a run after an answer's response was lost,
 * so a stale "couldn't send" isn't left beside the answer it was about.
 */
export function answered(run: DuoActivityRun, roundKey: string): boolean {
  // A finished run has moved past every round.
  if (run.status === "completed") return true;
  switch (run.kind) {
    case "this_or_that":
    case "would_you_rather":
    case "who_more_likely":
    case "never_have_i_ever":
    case "who_more_likely_after_dark":
    case "never_have_i_ever_after_dark": {
      const ids: readonly { questionId: string }[] = [...run.rounds, ...run.sealed];
      return ids.some((answer) => answer.questionId === roundKey);
    }
    case "guess_me":
      return run.rounds.some((round) => round.questionId === roundKey);
    case "two_truths":
      return roundKey === "statements" ? run.statements !== null : roundKey === "guess" && run.guess !== null;
    case "our_questions":
    case "campus_memory":
    case "first_hangout":
    case "campus_bingo":
    case "song_swap":
      return run.mine !== null;
    case "movie_pick": {
      const n = roundNumber(roundKey, "r");
      return n !== null && (run.rounds[n - 1]?.mine ?? null) !== null;
    }
    case "stone_paper_scissors": {
      // Round n is thrown once it's revealed, or while it's the one your throw waits on.
      const n = roundNumber(roundKey, "r");
      return n !== null && (run.rounds.length >= n || (run.rounds.length === n - 1 && run.sealed !== null));
    }
    case "name_place_animal_thing": {
      const opened = roundNumber(roundKey, "r", "-open");
      const n = opened ?? roundNumber(roundKey, "r");
      if (n === null) return false;
      const handedIn = run.rounds.length >= n || run.sealed.includes(n);
      return handedIn || (opened !== null && run.openRound === n);
    }
    case "book_cricket": {
      const n = roundNumber(roundKey, "b");
      const mine = run.innings.find((innings) => innings.batter === "me");
      return n !== null && (mine?.balls.length ?? 0) >= n;
    }
    case "tic_tac_toe":
    case "dots_and_boxes":
    case "drop_four":
    case "chess": {
      if (run.kind === "chess" && roundKey === "resign") return run.result === "resigned";
      const n = roundNumber(roundKey, "m");
      return n !== null && run.moves.length >= n;
    }
    case "ludo":
      // A choice is in once the game no longer waits on that key.
      return roundKey === "resign" ? run.winner !== null : run.key !== roundKey;
    case "quiz_battle":
    case "word_battle": {
      const opened = roundNumber(roundKey, "r", "-open");
      const n = opened ?? roundNumber(roundKey, "r");
      if (n === null) return false;
      const handedIn = run.rounds.length >= n || run.sealed.includes(n);
      return handedIn || (opened !== null && run.openRound === n);
    }
    case "petals": {
      if (roundKey === "word") return run.pattern !== null || run.word !== null;
      const n = roundNumber(roundKey, "g");
      return n !== null && run.guesses.length >= n;
    }
    case "rough_sketch": {
      if (roundKey === "sketch") return run.hasDrawing;
      const n = roundNumber(roundKey, "g");
      return n !== null && run.guesses.length >= n;
    }
    case "truth_or_dare": {
      // A pick shows as its turn; a reply as that turn's outcome.
      const picked = roundNumber(roundKey, "t", "-pick");
      if (picked !== null) return run.turns.length >= picked;
      const n = roundNumber(roundKey, "t");
      return n !== null && (run.turns[n - 1]?.outcome ?? null) !== null;
    }
    case "egg_race":
      return roundKey === "run" && run.mine !== null;
    case "swim_team":
      return roundKey === "result" && run.submitted;
  }
}
