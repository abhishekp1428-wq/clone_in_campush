# Phase 15: Music and film providers (why the demo catalogue stays)

Checked 2026-10-06 against the providers' own published terms. This backs
decision D5: no licensed provider in this run. The labelled demo catalogue
stays, shared through the server.

Campus Crush is a **commercial** app: it sells paid plans (Crush+). That
decides most of the answers below.

## Spotify (music)

Sources: [Developer Policy](https://developer.spotify.com/policy), [Developer Terms](https://developer.spotify.com/terms).

- Developer Policy, "Streaming and Commercial Use": commercial uses are not
  permitted for Spotify developer apps, except apps that don't stream.
- Streaming through the Spotify Platform is only for subscribers to Spotify
  Premium.
- A streaming app must show cover art and metadata with any playback.
- Content may not be transferred to third parties.
- Listening together across users isn't addressed.

**For Campus Crush:** shared Spotify playback inside a paid app isn't
permitted. An app that doesn't stream (track metadata and "open in Spotify"
links) might be, subject to Spotify's approval and quotas. That's a Phase 21+
product decision.

## TMDB (film metadata)

Source: [API Terms of Use](https://www.themoviedb.org/api-terms-of-use), read
through search summaries (the page itself reset the connection).

- The basic licence doesn't allow commercial use: charging users for an app
  that integrates TMDB is commercial, and needs a separate written agreement.
- Attribution: the TMDB logo, less prominent than the app's own, plus the
  notice "This product uses TMDB and the TMDB APIs but is not endorsed,
  certified, or otherwise approved by TMDB."
- It provides metadata and images only. **There is no playback.**

**For Campus Crush:** real film metadata needs a commercial agreement with
TMDB, and still gives no legitimate way to watch a film together.

## YouTube (embedded playback)

Source: [YouTube API Services Developer Policies](https://developers.google.com/youtube/terms/developer-policies).

- The player must not be modified or blocked. Audio and video must not be
  separated, so there's no audio-only "music room". Nothing may play from a
  background player.
- Users must not be charged to watch content in an embedded player.
- Autoplay is discouraged.
- Synchronised "watch together" isn't explicitly addressed.

**For Campus Crush:** a possible later option is a visible, unmodified YouTube
player on each device, with play/pause kept in step through this phase's
shared playback. It would be free to watch and never audio-only. Licensed
films aren't on YouTube, but trailers and music videos are. Phase 21+, with a
product and legal review.

## What this phase does

- The rooms stay on the fictional demo catalogue: synthesised tracks and drawn
  screenings, labelled as demo content.
- Everything about them is shared through the server, so both students see
  and hear the same thing:
  - the queue and reactions;
  - the film;
  - play, pause and seek.
- The shared-playback layer (server-stamped, versioned) is independent of
  where the media comes from: a licensed player would plug into the same
  `MusicService` / `MovieService` interfaces.
