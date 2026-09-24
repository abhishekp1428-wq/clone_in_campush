import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check, Clock, Send, X } from "lucide-react";
import { ROOMS } from "@/config/rooms";
import { Photo } from "@/components/ui/Photo";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { DuoInvitation, DuoParticipant } from "@/types";
import { ROOM_ICONS } from "../icons";

/** How long a sent invitation's outcome stays on the Duo home (ms). */
const OUTCOME_VISIBLE_MS = 10 * 60 * 1000;

/** The invitation from the partner that's waiting for an answer: Join or Later. */
export function IncomingInvitation({
  invitation,
  partner,
  onJoin,
  onLater,
}: {
  invitation: DuoInvitation | null;
  partner: DuoParticipant;
  onJoin: (invitation: DuoInvitation) => void;
  onLater: (invitation: DuoInvitation) => void;
}) {
  return (
    <AnimatePresence initial={false}>
      {invitation && (
        <motion.section
          key={invitation.id}
          initial={{ opacity: 0, y: -8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}
          transition={SPRING.soft}
          className="mx-4 mt-4 flex items-center gap-3 rounded-[1.4rem] bg-foreground p-3.5 text-background shadow-[0_18px_40px_-20px_hsl(280_30%_15%/0.8)]"
          role="status"
          aria-live="polite"
        >
          <span className="relative shrink-0">
            <Photo src={partner.photo} alt="" frameClassName="h-11 w-11 rounded-full" />
            <RoomBadge room={invitation.room} />
          </span>
          <p className="min-w-0 flex-1 text-[0.88rem] leading-snug">
            <span className="font-semibold">{partner.name}</span> invited you to{" "}
            {ROOMS[invitation.room].title}.
          </p>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => onLater(invitation)}
              className="min-h-10 rounded-full px-3 text-xs font-semibold text-background/75 ring-1 ring-background/20 transition hover:bg-background/10"
            >
              Later
            </button>
            <button
              type="button"
              onClick={() => onJoin(invitation)}
              className="min-h-10 rounded-full bg-background px-4 text-xs font-semibold text-foreground tap"
            >
              Join
            </button>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

function RoomBadge({ room }: { room: DuoInvitation["room"] }) {
  const Icon = ROOM_ICONS[room];
  return (
    <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-foreground">
      <Icon className="h-3 w-3" aria-hidden />
    </span>
  );
}

/** The viewer's latest invitation and how it went: sent, seen, joined, not now, expired. */
export function SentInvitation({
  invitation,
  partner,
  now,
  onGo,
}: {
  invitation: DuoInvitation | null;
  partner: DuoParticipant;
  now: number;
  onGo: (invitation: DuoInvitation) => void;
}) {
  const visible =
    invitation !== null &&
    (invitation.status === "sent" ||
      invitation.status === "pending" ||
      now - (invitation.respondedAt ?? invitation.createdAt) < OUTCOME_VISIBLE_MS);
  const room = invitation ? ROOMS[invitation.room].title : "";
  const copy = invitation
    ? {
        sent: { icon: Send, text: `Invitation to ${room} sent`, tone: "text-muted-foreground" },
        pending: { icon: Clock, text: `Waiting for ${partner.name}…`, tone: "text-muted-foreground" },
        accepted: { icon: Check, text: `${partner.name} joined you in ${room}`, tone: "text-emerald-700" },
        declined: { icon: X, text: `${partner.name} can't right now. Maybe later.`, tone: "text-muted-foreground" },
        expired: { icon: Clock, text: `Your invitation to ${room} expired`, tone: "text-muted-foreground" },
      }[invitation.status]
    : null;
  return (
    <AnimatePresence initial={false}>
      {visible && invitation && copy && (
        <motion.div
          key={invitation.id}
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          className="overflow-hidden"
        >
          <div className="mx-4 mt-3 flex min-h-12 items-center gap-2.5 rounded-2xl bg-card/90 px-3.5 py-2 ring-1 ring-border" role="status" aria-live="polite">
            <copy.icon className={cn("h-4 w-4 shrink-0", copy.tone)} aria-hidden />
            <span className={cn("min-w-0 flex-1 text-[0.82rem]", copy.tone)}>{copy.text}</span>
            {invitation.status === "accepted" && (
              <button
                type="button"
                onClick={() => onGo(invitation)}
                className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-foreground px-3 text-xs font-semibold text-background tap"
              >
                Go <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
