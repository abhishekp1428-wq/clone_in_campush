import { MUSIC_TRACKS } from "@/data/music";
import { SynthPlayer } from "@/services/audio/SynthPlayer";
import type { MusicTrack } from "@/types";
import type { MusicPlayer, MusicService } from "./MusicService";

/**
 * The demo catalogue (data/demoCatalogue.json, the same package the server
 * reads), synthesised in the browser: nothing licensed, nothing streamed.
 */
export class DemoMusicService implements MusicService {
  readonly player: MusicPlayer = new SynthPlayer(1);
  readonly sourceLabel = "Original track · made in your browser";

  catalog(): readonly MusicTrack[] {
    return MUSIC_TRACKS;
  }

  track(id: string): MusicTrack | undefined {
    return MUSIC_TRACKS.find((track) => track.id === id);
  }
}
