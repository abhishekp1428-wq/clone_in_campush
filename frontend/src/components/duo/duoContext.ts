import { useOutletContext } from "react-router-dom";
import type { SharedPlaybackControls } from "@/hooks/useSharedPlayback";
import type { SharedSignal } from "@/lib/sharedContext";
import type {
  DiscoveryProfile,
  Duo,
  DuoParticipant,
  DuoPresence,
  DuoRoomId,
  UserProfile,
} from "@/types";

/** What every screen inside a Duo receives from the Duo layout. */
export interface DuoContext {
  duo: Duo;
  profile: DiscoveryProfile;
  signals: readonly SharedSignal[];
  viewer: UserProfile | null;
  /** The two people, as the UI shows them. */
  partner: DuoParticipant;
  me: DuoParticipant;
  presence: DuoPresence;
  /** Whether this device plays along with the Duo's music and film. */
  playback: SharedPlaybackControls;
  /** True until this Duo's runs and shared moments have arrived. */
  contentLoading: boolean;
  /** Opens a room with the card-to-room transition, from the tapped element. */
  openRoom: (room: DuoRoomId, from?: HTMLElement | null, path?: string) => void;
}

export function useDuoContext(): DuoContext {
  return useOutletContext<DuoContext>();
}

/** The viewer's first name, for "Aarushi & Shrey". */
export function firstName(user: UserProfile | null): string {
  return user?.name.trim().split(/\s+/)[0] || "You";
}
