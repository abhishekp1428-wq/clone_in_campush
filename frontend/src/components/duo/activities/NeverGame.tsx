import { haveSubject, neverStatement } from "@/lib/activities";
import type { NeverRound } from "@/types";
import { SealedRoundsGame, type SealedRound } from "./SealedRoundsGame";
import type { ActivityScreenProps } from "./types";

const isNever = (round: SealedRound): round is NeverRound =>
  typeof round.mine === "boolean" && typeof round.theirs === "boolean";

/** Never Have I Ever: each of you says whether you have. */
export function NeverGame(props: ActivityScreenProps) {
  const { partner } = props;
  return (
    <SealedRoundsGame
      {...props}
      kind="never_have_i_ever"
      options={[
        { value: "have", label: "I have" },
        { value: "never", label: "Never" },
      ]}
      question={(id) => {
        const found = neverStatement(id);
        return found ? `Never have I ever ${found.text}` : "Never have I ever…";
      }}
      revealLine={(round) => {
        if (!isNever(round)) return "";
        return haveSubject(round, partner.name)
          ? `${haveSubject(round, partner.name)}.`
          : "Neither of you has.";
      }}
      starter={(round) =>
        isNever(round) && (round.mine || round.theirs) ? (neverStatement(round.questionId)?.starter ?? null) : null
      }
      answerFor={(value) => ({ type: "have", have: value === "have" })}
      valueOf={(pick) => (pick === true ? "have" : "never")}
    />
  );
}
