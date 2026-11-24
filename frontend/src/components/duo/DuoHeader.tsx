import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, BellOff, MoreHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { DuoParticipant } from "@/types";
import { DuoAvatars } from "./DuoAvatars";
import {
  DUO_BACK_SIZE,
  DUO_HEADER_BOTTOM,
  DUO_HEADER_PAD_X,
  DUO_HEADER_ROW,
} from "./duoHeaderGeometry";

interface DuoHeaderProps {
  partner: DuoParticipant;
  me: DuoParticipant;
  subtitle: ReactNode;
  muted?: boolean;
  /** The masthead has scrolled under the header: go solid and show who this Duo is. */
  scrolled?: boolean;
  onBack: () => void;
  backLabel: string;
  onMore?: () => void;
}

/**
 * Back and settings over the masthead; once the masthead scrolls away, a solid
 * bar with the two small photos and "Kavya & you".
 */
export function DuoHeader({
  partner,
  me,
  subtitle,
  muted = false,
  scrolled = false,
  onBack,
  backLabel,
  onMore,
}: DuoHeaderProps) {
  const reduce = useReducedMotion();
  const fade = { duration: reduce ? 0 : 0.2 };
  return (
    // Transparent over the masthead; a solid bar once content scrolls under it.
    // No backdrop blur, which re-renders on every scroll frame.
    <header
      className={cn(
        "sticky top-0 z-20 pt-[max(0.75rem,env(safe-area-inset-top))] transition-[background-color,box-shadow] duration-200",
        scrolled ? "bg-background/97 shadow-[0_1px_0_hsl(var(--border))]" : "bg-transparent",
      )}
      style={{ paddingLeft: DUO_HEADER_PAD_X, paddingRight: DUO_HEADER_PAD_X, paddingBottom: DUO_HEADER_BOTTOM }}
    >
      {/* At least the row; taller when large text makes the name and its line taller, never spilling under the clock. */}
      <div className="flex items-center gap-2.5" style={{ minHeight: DUO_HEADER_ROW }}>
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          className="flex shrink-0 items-center justify-center rounded-full ring-1 ring-border transition-colors hover:bg-card tap"
          style={{ width: DUO_BACK_SIZE, height: DUO_BACK_SIZE }}
        >
          <ArrowLeft className="h-5 w-5" aria-hidden />
        </button>
        <AnimatePresence initial={false}>
          {scrolled && (
            <motion.span
              key="avatars"
              initial={{ opacity: 0, scale: reduce ? 1 : 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: reduce ? 1 : 0.8 }}
              transition={fade}
            >
              <DuoAvatars
                partnerPhoto={partner.photo}
                partnerName={partner.name}
                viewerPhoto={me.photo}
                size={30}
                overlap={9}
              />
            </motion.span>
          )}
        </AnimatePresence>
        <div className="min-w-0 flex-1 text-center">
          <AnimatePresence initial={false}>
            {scrolled && (
              <motion.div
                key="title"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={fade}
              >
                <p className="truncate font-title text-[1.12rem] leading-tight">{partner.name} &amp; you</p>
                <p className="flex items-center justify-center gap-1 truncate text-[0.79rem] text-muted-foreground">
                  {muted && <BellOff className="h-3 w-3" aria-label="Muted" />}
                  {subtitle}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {onMore ? (
          <button
            type="button"
            onClick={onMore}
            aria-label="Duo settings"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-card"
          >
            <MoreHorizontal className="h-5 w-5" aria-hidden />
          </button>
        ) : (
          <span className="w-11 shrink-0" aria-hidden />
        )}
      </div>
    </header>
  );
}
