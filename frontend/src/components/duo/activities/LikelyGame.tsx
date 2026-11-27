import { likelyQuestion } from "@/lib/activities";
import { likelyLine } from "@/lib/games/likely";
import type { LikelyRound } from "@/types";
import { Portrait } from "./ActivityShell";
import { SealedRoundsGame, type SealedRound } from "./SealedRoundsGame";
import type { ActivityScreenProps } from "./types";

const isLikely = (round: SealedRound): round is LikelyRound =>
  typeof round.mine === "string" && typeof round.theirs === "string";

type LikelyKind = "who_more_likely" | "who_more_likely_after_dark";

/** Who's More Likely (or its After Dark pack): each of you points at one of the two of you. */
function Likely({ kind, ...props }: ActivityScreenProps & { kind: LikelyKind }) {
  const { me, partner } = props;
  return (
    <SealedRoundsGame
      {...props}
      kind={kind}
      options={[
        { value: "me", label: "You", mark: <Portrait src={me.photo} label="" size={40} className="ring-0" /> },
        {
          value: "them",
          label: partner.name,
          mark: <Portrait src={partner.photo} label="" size={40} className="ring-0" />,
        },
      ]}
      question={(id, prompts) => {
        // An After Dark card comes with its run; the public pack's are the app's own.
        const found = prompts?.[id] ?? likelyQuestion(id)?.prompt;
        return found ? `Who's more likely to ${found}?` : "Who's more likely?";
      }}
      revealLine={(round) => (isLikely(round) ? likelyLine(round, partner.name) : "")}
      answerFor={(value) => ({ type: "point", at: value === "me" ? "me" : "them" })}
      valueOf={(pick) => (pick === "me" || pick === "them" ? pick : null)}
    />
  );
}

export function LikelyGame(props: ActivityScreenProps) {
  return <Likely {...props} kind="who_more_likely" />;
}

export function LikelyAfterDarkGame(props: ActivityScreenProps) {
  return <Likely {...props} kind="who_more_likely_after_dark" />;
}
