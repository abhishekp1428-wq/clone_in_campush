import { likelyQuestion } from "@/lib/activities";
import { likelyLine } from "@/lib/games/likely";
import type { LikelyRound } from "@/types";
import { Portrait } from "./ActivityShell";
import { SealedRoundsGame, type SealedRound } from "./SealedRoundsGame";
import type { ActivityScreenProps } from "./types";

const isLikely = (round: SealedRound): round is LikelyRound =>
  typeof round.mine === "string" && typeof round.theirs === "string";

/** Who's More Likely: each of you points at one of the two of you. */
export function LikelyGame(props: ActivityScreenProps) {
  const { me, partner } = props;
  return (
    <SealedRoundsGame
      {...props}
      kind="who_more_likely"
      options={[
        { value: "me", label: "You", mark: <Portrait src={me.photo} label="" size={40} className="ring-0" /> },
        {
          value: "them",
          label: partner.name,
          mark: <Portrait src={partner.photo} label="" size={40} className="ring-0" />,
        },
      ]}
      question={(id) => {
        const found = likelyQuestion(id);
        return found ? `Who's more likely to ${found.prompt}?` : "Who's more likely?";
      }}
      revealLine={(round) => (isLikely(round) ? likelyLine(round, partner.name) : "")}
      answerFor={(value) => ({ type: "point", at: value === "me" ? "me" : "them" })}
      valueOf={(pick) => (pick === "me" || pick === "them" ? pick : null)}
    />
  );
}
