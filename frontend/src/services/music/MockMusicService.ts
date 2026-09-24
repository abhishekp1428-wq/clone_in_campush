import { MUSIC_TRACKS } from "@/data/music";
import { SynthPlayer } from "@/services/audio/SynthPlayer";
import type { MusicTrack } from "@/types";
import type { MusicPlayer, MusicService } from "./MusicService";

/** Demo catalogue, synthesised in the browser: nothing licensed, nothing streamed. */
export class MockMusicService implements MusicService {
  readonly player: MusicPlayer = new SynthPlayer(1);
  readonly sourceLabel = "Demo track · made in your browser";

  catalog(): readonly MusicTrack[] {
    return MUSIC_TRACKS;
  }

  track(id: string): MusicTrack | undefined {
    return MUSIC_TRACKS.find((track) => track.id === id);
  }
}
