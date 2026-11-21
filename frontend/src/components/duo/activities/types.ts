import type {
  DiscoveryProfile,
  Duo,
  DuoParticipant,
  DuoPresence,
  UserProfile,
} from "@/types";

/**
 * A finished game opened again before its finish was seen on this device
 * (Ruling 31): the screen shows that run's finish instead of starting one.
 */
export interface UnseenFinish {
  runId: string;
  /** Play again: on to the game's cover, where the next one starts. */
  onAgain: () => void;
}

/** What every activity screen receives. New activities implement this too. */
export interface ActivityScreenProps {
  duo: Duo;
  profile: DiscoveryProfile;
  viewer: UserProfile | null;
  partner: DuoParticipant;
  me: DuoParticipant;
  presence: DuoPresence;
  /** The other person is in this activity's room right now (the server's presence). */
  live: boolean;
  /** Back to the Duo. */
  onClose: () => void;
  /** Open the conversation (an activity may have left a starter there). */
  onTalk: () => void;
  /** Show this finished run first, rather than starting the game (a game screen only). */
  unseen?: UnseenFinish;
}
