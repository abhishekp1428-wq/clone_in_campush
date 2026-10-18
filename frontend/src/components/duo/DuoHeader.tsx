import { AnimatePresence, motion } from "framer-motion";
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
  /** Content has scrolled under the header: go solid and show the small portraits. */
  scrolled?: boolean;
  onBack: () => void;
  backLabel: string;
  onMore?: () => void;
}

/** "Aarushi & Shrey · Your Duo": minimal, so the connection below stays the focus. */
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
  return (
    // Transparent over the Duo's warm glow at the top; a solid bar once content
    // scrolls under it. No backdrop blur, which re-renders on every scroll frame.
    <header
      className={cn(
        "sticky top-0 z-20 pt-[max(0.75rem,env(safe-area-inset-top))] transition-[background-color,box-shadow] duration-200",
        scrolled ? "bg-background/[0.97] shadow-[0_1px_0_hsl(var(--border))]" : "bg-transparent",
      )}
      style={{ paddingLeft: DUO_HEADER_PAD_X, paddingRight: DUO_HEADER_PAD_X, paddingBottom: DUO_HEADER_BOTTOM }}
    >
      <div className="flex items-center gap-2.5" style={{ height: DUO_HEADER_ROW }}>
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          className="flex shrink-0 items-center justify-center rounded-full bg-card/80 ring-1 ring-border transition hover:bg-card tap"
          style={{ width: DUO_BACK_SIZE, height: DUO_BACK_SIZE }}
        >
          <ArrowLeft className="h-[1.1rem] w-[1.1rem]" />
        </button>
        <AnimatePresence initial={false}>
          {scrolled && (
            <motion.span
              key="avatars"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ duration: 0.2 }}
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
          <p className="truncate font-display text-[1.12rem] leading-tight">
            {partner.name} &amp; {me.name}
          </p>
          <p className="flex items-center justify-center gap-1 truncate text-[0.72rem] text-muted-foreground">
            {muted && <BellOff className="h-3 w-3" aria-label="Muted" />}
            {subtitle}
          </p>
        </div>
        {onMore ? (
          <button
            type="button"
            onClick={onMore}
            aria-label="Duo settings"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-card"
          >
            <MoreHorizontal className="h-5 w-5" />
          </button>
        ) : (
          <span className="w-10 shrink-0" aria-hidden />
        )}
      </div>
    </header>
  );
}
