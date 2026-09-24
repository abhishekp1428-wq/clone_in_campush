import type {
  DiscoveryProfile,
  Duo,
  DuoParticipant,
  DuoPresence,
  UserProfile,
} from "@/types";

/** What every activity screen receives. New activities implement this too. */
export interface ActivityScreenProps {
  duo: Duo;
  profile: DiscoveryProfile;
  viewer: UserProfile | null;
  partner: DuoParticipant;
  me: DuoParticipant;
  presence: DuoPresence;
  /** The partner answers within seconds (rather than later). */
  live: boolean;
  /** Back to the Duo. */
  onClose: () => void;
  /** Open the conversation (an activity may have left a starter there). */
  onTalk: () => void;
}
