import { campusService } from "@/services";

const MUTE_STORAGE_KEY = "campus_crush_campus_music_muted_v1";
const PLAYBACK_CACHE_MS = 5 * 60 * 1000;
const VISIBLE_RATIO = 0.6;
const PREVIEW_SECONDS = 30;

interface PlaybackCacheEntry {
  url: string;
  expiresAt: number;
}

export interface EntryState {
  visible: boolean;
  active: boolean;
  audioReady: boolean;
  playing: boolean;
  soundUnlocked: boolean;
  muted: boolean;
  progress: number;
}

interface SongEntry {
  postId: string;
  ratio: number;
  audio: HTMLAudioElement | null;
  loading: boolean;
  failed: boolean;
  playPending: boolean;
  playing: boolean;
  progress: number;
  notify: (state: EntryState) => void;
}

const entries = new Map<symbol, SongEntry>();
const playbackCache = new Map<string, PlaybackCacheEntry>();
const pendingPlayback = new Map<string, Promise<string | null>>();
const legacyPlayers = new Set<() => void>();
let current: SongEntry | null = null;
let soundUnlocked = false;
let muted = false;
let muteLoaded = false;
let blocked = false;
let guardsInstalled = false;
let dialogObserver: MutationObserver | null = null;
let cacheTimer: number | null = null;

function loadMutedPreference() {
  if (muteLoaded) return;
  muteLoaded = true;
  try {
    muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === "true";
  } catch {
    muted = false;
  }
}

function snapshot(entry: SongEntry): EntryState {
  return {
    visible: entry.ratio >= VISIBLE_RATIO,
    active: current === entry,
    audioReady: entry.audio !== null,
    playing: entry.playing,
    soundUnlocked,
    muted,
    progress: entry.progress,
  };
}

function notify(entry: SongEntry) {
  entry.notify(snapshot(entry));
}

function notifyAll() {
  for (const entry of entries.values()) notify(entry);
}

function stopAudio(entry: SongEntry | null) {
  if (!entry?.audio) return;
  entry.audio.pause();
  try {
    entry.audio.currentTime = 0;
  } catch {
    // Some browsers reject seeking until media metadata has loaded.
  }
  entry.playPending = false;
  entry.playing = false;
  entry.progress = 0;
  notify(entry);
}

function isBlockedByPage() {
  return document.hidden || Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
}

function canPlay(entry: SongEntry) {
  return current === entry && entry.ratio >= VISIBLE_RATIO && soundUnlocked && !blocked;
}

async function tryPlay(entry: SongEntry) {
  if (!canPlay(entry) || !entry.audio || entry.playPending || entry.playing) return;
  for (const stop of [...legacyPlayers]) stop();
  entry.audio.muted = muted;
  entry.playPending = true;
  try {
    await entry.audio.play();
    entry.playPending = false;
    if (!canPlay(entry)) {
      stopAudio(entry);
      return;
    }
    entry.playing = true;
    notify(entry);
  } catch (error: unknown) {
    entry.playPending = false;
    entry.playing = false;
    const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    console.warn(`[Campus music] audio.play() rejected: ${reason}`);
    notify(entry);
  }
}

function makeAudio(entry: SongEntry, url: string) {
  if (entry.audio) return entry.audio;
  const audio = new Audio(url);
  audio.loop = true;
  audio.muted = muted;
  audio.addEventListener("timeupdate", () => {
    if (current !== entry) return;
    if (audio.currentTime >= PREVIEW_SECONDS) {
      audio.currentTime = 0;
      entry.progress = 0;
      notify(entry);
      return;
    }
    entry.progress = audio.currentTime;
    notify(entry);
  });
  audio.addEventListener("ended", () => {
    if (current !== entry) return;
    audio.currentTime = 0;
    entry.progress = 0;
    entry.playing = false;
    entry.playPending = false;
    void tryPlay(entry);
  });
  audio.addEventListener("pause", () => {
    if (current !== entry || entry.playPending) return;
    entry.playing = false;
    notify(entry);
  });
  entry.audio = audio;
  return audio;
}

async function playbackUrl(postId: string): Promise<string | null> {
  const cached = playbackCache.get(postId);
  if (cached && cached.expiresAt > Date.now()) return cached.url;
  playbackCache.delete(postId);
  const pending = pendingPlayback.get(postId);
  if (pending) return pending;

  const request = campusService.playback(postId)
    .then(({ previewUrl }) => {
      playbackCache.set(postId, { url: previewUrl, expiresAt: Date.now() + PLAYBACK_CACHE_MS });
      return previewUrl;
    })
    .catch(() => null)
    .finally(() => pendingPlayback.delete(postId));
  pendingPlayback.set(postId, request);
  return request;
}

async function loadAndPlay(entry: SongEntry) {
  if (entry.loading || entry.failed || entry.audio || blocked) return;
  entry.loading = true;
  const url = await playbackUrl(entry.postId);
  entry.loading = false;
  if (!url) {
    entry.failed = true;
    notify(entry);
    return;
  }
  makeAudio(entry, url);
  notify(entry);
  if (soundUnlocked) await tryPlay(entry);
}

function chooseMostVisible() {
  if (blocked) return;
  let best: SongEntry | null = null;
  for (const entry of entries.values()) {
    if (entry.ratio < VISIBLE_RATIO) continue;
    if (best === null || entry.ratio > best.ratio || (entry.ratio === best.ratio && entry === current)) {
      best = entry;
    }
  }
  if (best !== current) {
    stopAudio(current);
    current = best;
  }
  notifyAll();
  if (current) {
    if (current.audio) void tryPlay(current);
    else void loadAndPlay(current);
  }
}

function syncPageBlock() {
  const nextBlocked = isBlockedByPage();
  if (nextBlocked === blocked) return;
  blocked = nextBlocked;
  if (blocked) stopAudio(current);
  else chooseMostVisible();
  notifyAll();
}

function onUserGesture() {
  if (!soundUnlocked) {
    soundUnlocked = true;
    notifyAll();
  }
  if (current?.audio) void tryPlay(current);
}

function installGuards() {
  if (guardsInstalled) return;
  guardsInstalled = true;
  blocked = isBlockedByPage();
  document.addEventListener("visibilitychange", syncPageBlock);
  window.addEventListener("pointerdown", onUserGesture, true);
  window.addEventListener("touchstart", onUserGesture, true);
  window.addEventListener("keydown", onUserGesture, true);
  dialogObserver = new MutationObserver(syncPageBlock);
  dialogObserver.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["role", "aria-modal"] });
}

function removeGuardsIfUnused() {
  if (entries.size || !guardsInstalled) return;
  guardsInstalled = false;
  document.removeEventListener("visibilitychange", syncPageBlock);
  window.removeEventListener("pointerdown", onUserGesture, true);
  window.removeEventListener("touchstart", onUserGesture, true);
  window.removeEventListener("keydown", onUserGesture, true);
  dialogObserver?.disconnect();
  dialogObserver = null;
  if (cacheTimer !== null) window.clearInterval(cacheTimer);
  cacheTimer = null;
}

function pruneCache() {
  const now = Date.now();
  for (const [postId, value] of playbackCache) {
    if (value.expiresAt <= now) playbackCache.delete(postId);
  }
}

export function registerCampusSong(postId: string, onChange: (state: EntryState) => void) {
  loadMutedPreference();
  installGuards();
  if (cacheTimer === null) cacheTimer = window.setInterval(pruneCache, 60_000);
  const key = Symbol(postId);
  const entry: SongEntry = {
    postId,
    ratio: 0,
    audio: null,
    loading: false,
    failed: false,
    playPending: false,
    playing: false,
    progress: 0,
    notify: onChange,
  };
  entries.set(key, entry);
  notify(entry);

  return {
    setVisibility(ratio: number) {
      entry.ratio = Math.max(0, Math.min(1, ratio));
      if (entry.ratio < VISIBLE_RATIO && current === entry) stopAudio(entry);
      chooseMostVisible();
    },
    unregister() {
      stopAudio(entry);
      entries.delete(key);
      if (current === entry) current = null;
      chooseMostVisible();
      removeGuardsIfUnused();
    },
  };
}

export function toggleCampusMusicMute() {
  loadMutedPreference();
  muted = !muted;
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, String(muted));
  } catch {
    // Playback still works when storage is unavailable.
  }
  for (const entry of entries.values()) {
    if (entry.audio) entry.audio.muted = muted;
    notify(entry);
  }
}

/** Unlocks audio from a direct user input handler, without awaiting first. */
export function unlockCampusSound() {
  onUserGesture();
}

/** Stops all Campus media when a viewer or another overlay opens. */
export function pauseCampusSongs() {
  for (const stop of [...legacyPlayers]) stop();
  stopAudio(current);
}

/** Keeps existing Campus video controls able to stop their media players. */
export function registerCampusSongPlayer(stop: () => void) {
  legacyPlayers.add(stop);
  return () => legacyPlayers.delete(stop);
}
