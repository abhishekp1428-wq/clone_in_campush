import type { ActivityKind, DuoId, DuoRoomId } from "@/types";

/** Every route path in the app. Navigate with these instead of string literals. */
export const ROUTES = {
  root: "/",
  welcome: "/welcome",
  login: "/login",
  signup: "/signup",
  onboarding: "/onboarding",
  discover: "/discover",
  matches: "/matches",
  chats: "/chats",
  campus: "/campus",
  campusGame: "/campus/game/:gameId",
  raftRally: "/campus/raft-rally",
  duo: "/duo/:duoId",
  profile: "/profile",
  editProfile: "/edit-profile",
  settings: "/settings",
  preferences: "/preferences",
  plan: "/plan",
  payments: "/payments",
  invite: "/invite",
  notifications: "/notifications",
  help: "/help",
  privacy: "/privacy",
  guidelines: "/guidelines",
  terms: "/terms",
  refunds: "/refunds",
  contact: "/contact",
  about: "/about",
  childSafety: "/child-safety",
  deleteAccount: "/delete-account",
  admin: "/admin",
} as const;

export type AppPath = (typeof ROUTES)[Exclude<keyof typeof ROUTES, "duo" | "campusGame">];

/** A live game started from the Campus feed. */
export const campusGamePath = (gameId: string) => `/campus/game/${encodeURIComponent(gameId)}`;

/** A Duo's home. */
export const duoPath = (duoId: DuoId) => `/duo/${encodeURIComponent(duoId)}`;

/** The conversation inside a Duo. */
export const duoChatPath = (duoId: DuoId) => `${duoPath(duoId)}/chat`;

/** The Duo's shared moments. */
export const duoMomentsPath = (duoId: DuoId) => `${duoPath(duoId)}/moments`;

/** A room inside a Duo (Music, Movie, Games…). */
export const duoRoomPath = (duoId: DuoId, room: DuoRoomId) =>
  room === "moments" ? duoMomentsPath(duoId) : `${duoPath(duoId)}/room/${room}`;

/** An activity inside a Duo. */
export const duoActivityPath = (duoId: DuoId, kind: ActivityKind) =>
  `${duoPath(duoId)}/play/${kind}`;
