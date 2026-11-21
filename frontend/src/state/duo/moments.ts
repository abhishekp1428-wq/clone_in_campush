// The Duo's shared history, as the server kept it (Phase 16).
//
// A moment used to exist only while the thing that made it was still in view:
// activity moments were rebuilt from the runs that load with the Duo, room
// moments from the reaction to whatever was playing, and the list itself was
// kept on the device. A song loved weeks ago was therefore written to the
// server and then unreachable.
//
// The server now serves the timeline, and this words each moment from what the
// app already has: the run for an activity, the catalogue for a song or a film.
// A moment whose source this build cannot word is skipped rather than shown as
// a blank card.
import { isActivityKind } from "@/config/activities";
import { songLovedMoment } from "@/lib/activities";
import { movieById, trackById } from "@/lib/media";
import type { ServerMoment } from "@/services/duos/DuoService";
import type { Duo, SharedMoment } from "@/types";
import { momentText } from "./activities";
import { roomOf } from "./model";

/** The run id in "run:<id>", or null for a source that isn't a run. */
function runIdOf(moment: ServerMoment): string | null {
  if (moment.runId) return moment.runId;
  const [kind, rest] = [moment.sourceKey.slice(0, 4), moment.sourceKey.slice(4)];
  return kind === "run:" ? rest : null;
}

function worded(duo: Duo, moment: ServerMoment, partnerName: string | null): SharedMoment | null {
  if (moment.kind === "song_loved") {
    const track = trackById(moment.sourceKey.replace(/^song:/, ""));
    if (!track) return null;
    return {
      id: moment.id,
      room: "music",
      type: "song_loved",
      runId: moment.sourceKey,
      createdAt: moment.createdAt,
      ...songLovedMoment(track),
    };
  }
  if (moment.kind === "movie_night") {
    const movie = movieById(moment.sourceKey.replace(/^scene:/, ""));
    if (!movie) return null;
    return {
      id: moment.id,
      room: "movie",
      type: "movie_night",
      runId: moment.sourceKey,
      createdAt: moment.createdAt,
      title: `You both reacted to ${movie.moment.label}.`,
      detail: `${movie.title} · Movie Room`,
    };
  }
  // An activity's moment: its words come from the run, and often start with the
  // other person's name; without it, it waits (withServerRun words it later).
  if (!isActivityKind(moment.kind) || partnerName === null) return null;
  const runId = runIdOf(moment);
  const run = runId === null ? undefined : duo.runs.find((known) => known.id === runId);
  if (!run) return null;
  const text = momentText(duo, run, partnerName);
  if (!text) return null;
  return {
    id: moment.id,
    room: roomOf(run.kind),
    type: run.kind,
    runId: run.id,
    createdAt: moment.createdAt,
    ...text,
  };
}

/**
 * The Duo with the server's history merged in, oldest first.
 *
 * The server decides what happened and when, so its moments replace whatever
 * this device had for the same source. Moments the app cannot word yet are left
 * out, which keeps an older build from rendering an empty card for a kind it
 * does not know.
 */
export function withServerMoments(
  duo: Duo,
  moments: readonly ServerMoment[],
  /** Null while the other person's profile isn't known: their activity moments wait. */
  partnerName: string | null,
): Duo {
  const fromServer = [...moments]
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((moment) => worded(duo, moment, partnerName))
    .filter((moment): moment is SharedMoment => moment !== null);

  // The server's copy wins for any source it also knows about.
  const known = new Set(fromServer.map((moment) => moment.runId));
  const kept = duo.moments.filter((moment) => !known.has(moment.runId));
  const all = [...kept, ...fromServer].sort((a, b) => a.createdAt - b.createdAt);
  const unchanged =
    all.length === duo.moments.length &&
    all.every((moment, index) => moment.id === duo.moments[index]?.id);
  return unchanged ? duo : { ...duo, moments: all };
}
