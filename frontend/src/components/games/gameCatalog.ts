import type { CampusGameType } from "@/services";

export interface GameCatalogItem {
  type: CampusGameType;
  title: string;
  tagline: string;
  playersLabel: string;
  minPlayers: number;
  maxPlayers: number;
  accent: string;
  badge: string;
}

export const GAME_CATALOG: readonly GameCatalogItem[] = [
  {
    type: "ludo",
    title: "Ludo",
    tagline: "Classic 4-corner race with safe stars & captures",
    playersLabel: "2–4 Players",
    minPlayers: 2,
    maxPlayers: 4,
    accent: "from-rose-500/20 via-amber-500/15 to-emerald-500/20 border-rose-400/30",
    badge: "Featured",
  },
  {
    type: "chess",
    title: "Chess",
    tagline: "Full legal rules, checkmate & live board sync",
    playersLabel: "2 Players",
    minPlayers: 2,
    maxPlayers: 2,
    accent: "from-slate-500/20 via-zinc-500/15 to-amber-500/20 border-border",
    badge: "Strategy",
  },
  {
    type: "quiz_battle",
    title: "Quiz Battle",
    tagline: "7 fast rounds · 15s timer · speed bonus points",
    playersLabel: "2 Players",
    minPlayers: 2,
    maxPlayers: 2,
    accent: "from-violet-500/20 via-fuchsia-500/15 to-pink-500/20 border-violet-400/30",
    badge: "15s Blitz",
  },
  {
    type: "word_battle",
    title: "Word Battle",
    tagline: "3 timed rounds · craft words from 7-letter racks",
    playersLabel: "2–4 Players",
    minPlayers: 2,
    maxPlayers: 4,
    accent: "from-emerald-500/20 via-teal-500/15 to-cyan-500/20 border-emerald-400/30",
    badge: "Wordplay",
  },
];

export function gameInfo(type: CampusGameType): GameCatalogItem {
  return GAME_CATALOG.find((item) => item.type === type) ?? GAME_CATALOG[0]!;
}
