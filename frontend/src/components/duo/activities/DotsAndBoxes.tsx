import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import type { ActivityScreenProps } from "./types";

const KIND = "dots_and_boxes";

export function DotsAndBoxes({ partner, presence, onClose }: ActivityScreenProps) {
  return (
    <GameShell title={ACTIVITIES[KIND].title} kind={KIND} partner={partner} presence={presence} onClose={onClose}>
      <p className="m-auto px-8 text-center">This game isn't open yet.</p>
    </GameShell>
  );
}
