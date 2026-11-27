import { neverLine, neverStatement } from "@/lib/activities";
import type { NeverRound } from "@/types";
import { SealedRoundsGame, type SealedRound } from "./SealedRoundsGame";
import type { ActivityScreenProps } from "./types";

const isNever = (round: SealedRound): round is NeverRound =>
  typeof round.mine === "boolean" && typeof round.theirs === "boolean";

type NeverKind = "never_have_i_ever" | "never_have_i_ever_after_dark";

/** Never Have I Ever (or its After Dark pack): each of you says whether you have. */
function Never({ kind, ...props }: ActivityScreenProps & { kind: NeverKind }) {
  const { partner } = props;
  const afterDark = kind === "never_have_i_ever_after_dark";
  return (
    <SealedRoundsGame
      {...props}
      kind={kind}
      options={[
        { value: "have", label: "I have" },
        { value: "never", label: "Never" },
      ]}
      question={(id, prompts) => {
        // An After Dark card comes with its run; the public pack's are the app's own.
        const found = prompts?.[id] ?? neverStatement(id)?.text;
        return found ? `Never have I ever ${found}` : "Never have I ever…";
      }}
      revealLine={(round) => (isNever(round) ? neverLine(round, partner.name) : "")}
      // An After dark card is never put into the chat as a suggestion.
      starter={(round) =>
        !afterDark && isNever(round) && (round.mine || round.theirs)
          ? (neverStatement(round.questionId)?.starter ?? null)
          : null
      }
      answerFor={(value) => ({ type: "have", have: value === "have" })}
      valueOf={(pick) => (pick === true ? "have" : pick === false ? "never" : null)}
    />
  );
}

export function NeverGame(props: ActivityScreenProps) {
  return <Never {...props} kind="never_have_i_ever" />;
}

export function NeverAfterDarkGame(props: ActivityScreenProps) {
  return <Never {...props} kind="never_have_i_ever_after_dark" />;
}
