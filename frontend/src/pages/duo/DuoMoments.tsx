import { motion } from "framer-motion";
import { ArrowLeft, BookHeart } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { duoActivityPath, duoPath, duoRoomPath } from "@/app/routes";
import { useDuoContext } from "@/components/duo/duoContext";
import { MomentCard } from "@/components/duo/moments/MomentCard";
import { MomentDetailSheet } from "@/components/duo/moments/MomentDetailSheet";
import { CAN_GO_BACK, useBackNavigation } from "@/hooks/useBackNavigation";
import { formatShortDate } from "@/lib/date";
import { momentPlace } from "@/lib/duo";
import { SPRING } from "@/lib/motion";
import type { SharedMoment } from "@/types";

/**
 * Everything the two of you have done together, newest first. The long-term
 * memory of a Duo: opening it weeks later should feel like "we did this".
 */
export default function DuoMoments() {
  const { duo, partner, me } = useDuoContext();
  const navigate = useNavigate();
  const back = useBackNavigation(duoPath(duo.id));
  const [selected, setSelected] = useState<SharedMoment | null>(null);
  const moments = [...duo.moments].sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div className="min-h-app pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-10 flex items-center gap-2.5 bg-background/97 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={back}
          aria-label="Back to your Duo"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card/80 ring-1 ring-border transition hover:bg-card tap"
        >
          <ArrowLeft className="h-[1.1rem] w-[1.1rem]" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-title text-[1.2rem] leading-tight">Your moments</h1>
          <p className="truncate text-[0.79rem] text-muted-foreground">
            {partner.name} &amp; {me.name} · since {formatShortDate(duo.createdAt)}
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-md px-4">
        {moments.length === 0 ? (
          <div className="mt-16 flex flex-col items-center px-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-plum">
              <BookHeart className="h-6 w-6" aria-hidden />
            </span>
            <p className="mt-4 font-display text-[1.4rem]">Nothing kept yet.</p>
            <p className="mt-1.5 max-w-xs text-sm text-muted-foreground">
              Finish something together — a game, a question, a song you both like — and it'll live here.
            </p>
            <button
              type="button"
              onClick={() => navigate(duoRoomPath(duo.id, "games"), { state: CAN_GO_BACK })}
              className="mt-6 min-h-12 rounded-full bg-primary px-6 text-sm font-semibold text-ink tap"
            >
              Play something
            </button>
          </div>
        ) : (
          <ol className="space-y-2.5">
            {moments.map((moment, i) => (
              <motion.li
                key={moment.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING.card, delay: Math.min(i, 8) * 0.04 }}
              >
                <MomentCard
                  moment={moment}
                  isNew={moment.createdAt > duo.momentsSeenAt}
                  onOpen={setSelected}
                />
              </motion.li>
            ))}
          </ol>
        )}
        {moments.length > 0 && (
          <p className="mt-6 text-center text-xs text-muted-foreground">
            {moments.length} {moments.length === 1 ? "moment" : "moments"} · only the two of you can see these
          </p>
        )}
      </main>

      <MomentDetailSheet
        moment={selected}
        onClose={() => setSelected(null)}
        onRevisit={(item) => {
          setSelected(null);
          const { room, activity } = momentPlace(item);
          navigate(activity ? duoActivityPath(duo.id, activity) : duoRoomPath(duo.id, room), { state: CAN_GO_BACK });
        }}
      />
    </div>
  );
}
