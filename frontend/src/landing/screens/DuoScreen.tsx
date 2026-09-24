import { motion } from "framer-motion";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { ROOM_ICONS, ROOM_TONES } from "@/components/duo/icons";
import { ROOMS } from "@/config/rooms";
import { cn } from "@/lib/utils";
import type { DuoRoomId } from "@/types";
import { Face } from "../components/Face";
import { PARTNER, SHARED_SHORT, VIEWER } from "../data";
import { EASE } from "../tokens";

const SHOWN_ROOMS: readonly DuoRoomId[] = ["music", "movie", "games", "hangout"];

/** A Duo's home: the two of them, what they share, and rooms to go into. */
export function DuoScreen() {
  return (
    <div className="duo-atmosphere relative flex h-full flex-col px-5 pt-14">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-card ring-1 ring-border">
          <ArrowLeft className="h-4 w-4" />
        </span>
        <span className="flex -space-x-3">
          <Face src={PARTNER.photos[0]} px={40} className="h-10 w-10 rounded-full ring-2 ring-card" />
          <Face src={VIEWER.photo} px={40} className="h-10 w-10 rounded-full ring-2 ring-card" />
        </span>
        <span>
          <span className="block font-display text-[1.15rem] leading-tight">
            {PARTNER.name} &amp; {VIEWER.name}
          </span>
          <span className="block text-xs text-muted-foreground">Your Duo</span>
        </span>
      </div>

      <motion.div
        className="mt-6 rounded-[1.6rem] gradient-duo p-5 text-white"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: EASE }}
      >
        <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-white/65">
          Your Duo is just getting started
        </p>
        <p className="mt-2 font-display text-[1.6rem] leading-tight">You have a few things in common.</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SHARED_SHORT.slice(0, 3).map((line) => (
            <span key={line} className="rounded-full bg-white/15 px-2.5 py-1 text-[0.72rem] font-medium">
              {line}
            </span>
          ))}
        </div>
      </motion.div>

      <p className="mt-7 text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        Do something together
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {SHOWN_ROOMS.map((id, i) => {
          const Icon = ROOM_ICONS[id];
          return (
            <motion.div
              key={id}
              className={cn("flex h-[7.5rem] flex-col justify-between rounded-[1.3rem] p-3.5 text-white", ROOM_TONES[id].deep)}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: EASE, delay: 0.25 + i * 0.08 }}
            >
              <Icon className="h-5 w-5 text-white/85" />
              <span>
                <span className="block text-sm font-semibold">{ROOMS[id].title}</span>
                <span className="block text-[0.72rem] text-white/65">{ROOMS[id].headline}</span>
              </span>
            </motion.div>
          );
        })}
      </div>

      <div className="mt-5 flex items-center gap-3 rounded-[1.3rem] bg-card p-3.5 ring-1 ring-border">
        <MessageCircle className="h-5 w-5 shrink-0 text-primary" />
        <span className="min-w-0">
          <span className="block text-xs text-muted-foreground">{PARTNER.name}</span>
          <span className="block truncate text-sm">Okay, but where's the best coffee on campus?</span>
        </span>
      </div>
    </div>
  );
}
