import { motion } from "framer-motion";
import { Heart, RotateCcw, User, X } from "lucide-react";
import { ProfileCardFace } from "@/components/discovery/ProfileCardFace";
import { COLLEGE_NAME, DISCOVER_TAGLINE } from "@/config/campus";
import { deriveSharedSignals } from "@/lib/sharedContext";
import { NEXT_IN_PHONE, PARTNER_IN_PHONE, SHARED } from "../data";
import { EASE } from "../tokens";
import { MiniTabBar } from "./AppChrome";

const noop = () => {};

/** Discover, as the app draws it: the deck, the four actions, the tab bar. */
export function DiscoverScreen({ liked }: { liked: boolean }) {
  return (
    <div className="relative flex h-full flex-col bg-background px-4 pt-14">
      <div className="flex items-end justify-between">
        <div>
          <p className="font-display text-[2rem] leading-none">Discover</p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {COLLEGE_NAME} · {DISCOVER_TAGLINE}
          </p>
        </div>
        <span className="flex items-center gap-1.5 pb-0.5 text-sm font-medium">
          <Heart className="h-4 w-4 fill-primary text-primary" /> 7 likes left
        </span>
      </div>

      <div className="relative mt-4 h-[31rem]">
        <div className="absolute inset-0 translate-y-3 scale-[0.95] opacity-70">
          <ProfileCardFace
            profile={NEXT_IN_PHONE}
            signals={deriveSharedSignals(null, NEXT_IN_PHONE)}
            variant="photo"
            photoIndex={0}
            whyOpen={false}
            interactive={false}
            onToggleWhy={noop}
          />
        </div>
        <motion.div
          className="absolute inset-0"
          initial={false}
          animate={liked ? { x: 470, rotate: 16, opacity: 0 } : { x: 0, rotate: 0, opacity: 1 }}
          transition={{ duration: liked ? 0.75 : 0, ease: EASE }}
        >
          <ProfileCardFace
            profile={PARTNER_IN_PHONE}
            signals={SHARED.signals}
            variant="photo"
            photoIndex={0}
            whyOpen={false}
            interactive={false}
            onToggleWhy={noop}
          />
        </motion.div>
      </div>

      <div className="mt-5 flex items-center justify-center gap-4">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-card text-muted-foreground ring-1 ring-border">
          <RotateCcw className="h-5 w-5" />
        </span>
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-card ring-1 ring-border">
          <X className="h-7 w-7" />
        </span>
        <motion.span
          className="flex h-[4.6rem] w-[4.6rem] items-center justify-center rounded-full gradient-rose text-white shadow-[0_14px_30px_-10px_hsl(350_78%_55%/0.7)]"
          animate={liked ? { scale: [1, 0.86, 1.08, 1] } : { scale: 1 }}
          transition={{ duration: 0.5, ease: EASE }}
        >
          <Heart className="h-8 w-8 fill-current" />
        </motion.span>
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-card ring-1 ring-border">
          <User className="h-5 w-5" />
        </span>
      </div>

      <MiniTabBar active="Discover" />
    </div>
  );
}
