import { MUSIC_TRACKS } from "@/data/music";
import { SynthPlayer } from "@/services/audio/SynthPlayer";
import type { MusicTrack } from "@/types";
import { MixedPlayer } from "./MixedPlayer";
import type { MusicPlayer, MusicService } from "./MusicService";

/**
 * The demo catalogue (data/demoCatalogue.json, the same package the server
 * reads), synthesised in the browser; and, on a local prototype only, songs
 * found with Epidemic Sound search, streamed (MixedPlayer).
 */
export class DemoMusicService implements MusicService {
  readonly player: MusicPlayer = new MixedPlayer(new SynthPlayer(1));
  readonly sourceLabel = "Original track · made in your browser";

  catalog(): readonly MusicTrack[] {
    return MUSIC_TRACKS;
  }

  track(id: string): MusicTrack | undefined {
    return MUSIC_TRACKS.find((track) => track.id === id);
  }
}
