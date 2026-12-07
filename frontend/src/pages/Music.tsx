import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Headphones,
  Link2,
  Loader2,
  Music2,
  Pause,
  Play,
  Radio,
  Search,
  Users,
  Volume2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { musicJoinPath, ROUTES } from "@/app/routes";
import { useToast } from "@/components/ui/use-toast";
import { HlsAudioController, roomPositionNowMs } from "@/lib/hlsPlayer";
import { formatDuration } from "@/lib/media";
import { cn } from "@/lib/utils";
import {
  listenService,
  realtime,
  type ListenRoom,
  type ListenTrack,
  type RealtimeStatus,
} from "@/services";
import { describeError } from "@/services/api";
import { useSignedInUser } from "@/state/useApp";

type ListenMode = "solo" | "together";

const STARTER_QUERIES = ["chill", "acoustic", "indie", "ambient"] as const;
const DRIFT_CORRECTION_MS = 1500;

function extractRoomCode(input: string): string {
  const trimmed = input.trim();
  const joinMatch = trimmed.match(/\/music\/join\/([A-Za-z0-9]+)/i);
  if (joinMatch?.[1]) return joinMatch[1].toUpperCase();
  try {
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const url = new URL(trimmed);
      const codeParam = url.searchParams.get("code");
      if (codeParam) return codeParam.trim().toUpperCase();
    }
  } catch {
    // Plain code entered directly.
  }
  return trimmed.toUpperCase();
}

export default function Music() {
  const { roomCode: routeRoomCode } = useParams<{ roomCode?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const me = useSignedInUser();

  const initialJoinCode = routeRoomCode ?? searchParams.get("code") ?? "";
  const initialRoomId = searchParams.get("room") ?? "";

  const [mode, setMode] = useState<ListenMode>(
    initialJoinCode || initialRoomId ? "together" : "solo",
  );

  // Search state (shared by Solo Listening and Listen Together track picker)
  const [query, setQuery] = useState("chill");
  const [tracks, setTracks] = useState<ListenTrack[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [licensingNote, setLicensingNote] = useState<string>("");

  // Solo playback state
  const [soloTrack, setSoloTrack] = useState<ListenTrack | null>(null);
  const [soloPlaying, setSoloPlaying] = useState(false);
  const [soloPositionMs, setSoloPositionMs] = useState(0);
  const [soloBuffering, setSoloBuffering] = useState(false);

  // Listen Together state
  const [room, setRoom] = useState<ListenRoom | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState(initialJoinCode.toUpperCase());
  const [roomBusy, setRoomBusy] = useState(false);
  const [roomPositionMs, setRoomPositionMs] = useState(0);
  const [roomBuffering, setRoomBuffering] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [copiedKind, setCopiedKind] = useState<"code" | "link" | null>(null);
  const [rtStatus, setRtStatus] = useState<RealtimeStatus>(realtime.status);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playerRef = useRef<HlsAudioController | null>(null);
  const loadedStreamUrlRef = useRef<string>("");
  const streamCacheRef = useRef<Map<string, string>>(new Map());
  const clockOffsetRef = useRef<number>(0);
  const roomRef = useRef<ListenRoom | null>(null);
  roomRef.current = room;
  const autoJoinedRef = useRef<string>("");

  const ensureController = useCallback((): HlsAudioController | null => {
    const audio = audioRef.current;
    if (!audio) return null;
    if (!playerRef.current) {
      playerRef.current = new HlsAudioController(audio);
    }
    return playerRef.current;
  }, []);

  useEffect(() => {
    return () => {
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, []);

  const resolveStream = useCallback(async (trackId: string): Promise<string> => {
    const existing = streamCacheRef.current.get(trackId);
    if (existing) return existing;
    const result = await listenService.getTrackStream(trackId);
    streamCacheRef.current.set(trackId, result.url);
    return result.url;
  }, []);

  const runSearch = useCallback(
    async (rawQuery: string) => {
      const q = rawQuery.trim();
      if (!q) return;
      setSearching(true);
      setSearchError(null);
      try {
        const res = await listenService.searchTracks(q, 12);
        setTracks(res.tracks);
        setLicensingNote(res.licensingNote);
      } catch (err) {
        const msg = describeError(err);
        setSearchError(msg);
      } finally {
        setSearching(false);
      }
    },
    [],
  );

  // Initial catalog query once on mount so Solo search shows real Epidemic Sound results right away.
  useEffect(() => {
    void runSearch("chill");
  }, [runSearch]);

  // Monitor WebSocket status and room:updated push events
  useEffect(() => {
    const unsubStatus = realtime.onStatus(setRtStatus);
    const unsubEvents = realtime.on((event) => {
      if (event.type === "ready" && roomRef.current) {
        // Re-fetch authoritative snapshot on reconnect to catch any state missed offline.
        void listenService
          .getRoom(roomRef.current.roomId)
          .then((fresh) => {
            const offset = Date.parse(fresh.playback.serverTime) - Date.now();
            if (!Number.isNaN(offset)) clockOffsetRef.current = offset;
            setRoom(fresh);
          })
          .catch(() => undefined);
        return;
      }
      if (event.type === "listen:room:updated" && roomRef.current?.roomId === event.roomId) {
        const offset = Date.parse(event.room.playback.serverTime) - Date.now();
        if (!Number.isNaN(offset)) clockOffsetRef.current = offset;
        setRoom((prev) => {
          if (!prev) return event.room;
          if (event.room.playback.version < prev.playback.version) return prev;
          return event.room;
        });
      }
    });
    return () => {
      unsubStatus();
      unsubEvents();
    };
  }, []);

  // Join WebSocket room presence while inside a Listen Together room
  useEffect(() => {
    const activeId = mode === "together" ? room?.roomId : undefined;
    if (!activeId) return;
    realtime.enterListenRoom(activeId);
    return () => {
      realtime.leaveListenRoom(activeId);
    };
  }, [mode, room?.roomId]);

  // Auto-join from invite URL (/music/join/:roomCode, ?code=..., or ?room=...)
  useEffect(() => {
    const codeTarget = routeRoomCode ?? searchParams.get("code") ?? "";
    const idTarget = searchParams.get("room") ?? "";
    if (codeTarget) {
      const normalized = extractRoomCode(codeTarget);
      if (autoJoinedRef.current === `code:${normalized}`) return;
      autoJoinedRef.current = `code:${normalized}`;
      setMode("together");
      setJoinCodeInput(normalized);
      setRoomBusy(true);
      void listenService
        .joinRoom(normalized)
        .then((joined) => {
          const offset = Date.parse(joined.playback.serverTime) - Date.now();
          if (!Number.isNaN(offset)) clockOffsetRef.current = offset;
          setRoom(joined);
          navigate(`${ROUTES.music}?room=${encodeURIComponent(joined.roomId)}`, { replace: true });
        })
        .catch((err) => {
          toast({ title: "Couldn't join room", description: describeError(err) });
        })
        .finally(() => setRoomBusy(false));
      return;
    }
    if (idTarget && autoJoinedRef.current !== `room:${idTarget}`) {
      autoJoinedRef.current = `room:${idTarget}`;
      setMode("together");
      setRoomBusy(true);
      void listenService
        .getRoom(idTarget)
        .then((fetched) => {
          const offset = Date.parse(fetched.playback.serverTime) - Date.now();
          if (!Number.isNaN(offset)) clockOffsetRef.current = offset;
          setRoom(fetched);
        })
        .catch((err) => {
          toast({ title: "Couldn't load room", description: describeError(err) });
          setSearchParams({}, { replace: true });
        })
        .finally(() => setRoomBusy(false));
    }
  }, [routeRoomCode, searchParams, navigate, setSearchParams, toast]);

  // Sync HTML5 audio element with Solo OR Listen Together playback depending on mode
  useEffect(() => {
    if (mode !== "together" || !room?.track) return;
    const activeTrack = room.track;
    const playback = room.playback;
    const controller = ensureController();
    if (!controller) return;

    let cancelled = false;
    const targetMs = roomPositionNowMs(
      playback,
      activeTrack.durationMs,
      clockOffsetRef.current,
    );
    setRoomPositionMs(targetMs);

    const applyPlayback = async () => {
      setRoomBuffering(true);
      try {
        const url = await resolveStream(activeTrack.id);
        if (cancelled) return;
        const trackChanged = loadedStreamUrlRef.current !== url;
        if (trackChanged) {
          loadedStreamUrlRef.current = url;
          controller.load(url, targetMs);
        } else {
          const currentAudioMs = Math.round((controller.audio.currentTime || 0) * 1000);
          if (Math.abs(currentAudioMs - targetMs) > DRIFT_CORRECTION_MS) {
            controller.seekMs(targetMs);
          }
        }
        if (playback.playing) {
          try {
            await controller.play();
            if (!cancelled) setAudioBlocked(false);
          } catch {
            if (!cancelled) setAudioBlocked(true);
          }
        } else {
          controller.pause();
          setAudioBlocked(false);
        }
      } catch (err) {
        if (!cancelled) {
          toast({ title: "Stream unavailable", description: describeError(err) });
        }
      } finally {
        if (!cancelled) setRoomBuffering(false);
      }
    };

    void applyPlayback();
    return () => {
      cancelled = true;
    };
  }, [mode, room, ensureController, resolveStream, toast]);

  // Progress ticker for active player
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const timer = window.setInterval(() => {
      if (mode === "solo") {
        if (soloTrack) {
          const curMs = Math.round((audio.currentTime || 0) * 1000);
          setSoloPositionMs(
            soloTrack.durationMs > 0 ? Math.min(curMs, soloTrack.durationMs) : curMs,
          );
          if (audio.ended) setSoloPlaying(false);
        }
        return;
      }
      if (room?.track) {
        const targetMs = roomPositionNowMs(
          room.playback,
          room.track.durationMs,
          clockOffsetRef.current,
        );
        setRoomPositionMs(targetMs);
        if (
          room.playback.playing &&
          loadedStreamUrlRef.current &&
          !audio.paused &&
          !audioBlocked
        ) {
          const curMs = Math.round((audio.currentTime || 0) * 1000);
          if (Math.abs(curMs - targetMs) > DRIFT_CORRECTION_MS * 2) {
            playerRef.current?.seekMs(targetMs);
          }
        }
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [mode, soloTrack, room, audioBlocked]);

  // --- Solo actions --------------------------------------------------------------------------

  const playSoloTrack = async (track: ListenTrack) => {
    const controller = ensureController();
    if (!controller) return;
    if (soloTrack?.id === track.id) {
      if (soloPlaying) {
        controller.pause();
        setSoloPlaying(false);
      } else {
        try {
          await controller.play();
          setSoloPlaying(true);
        } catch (err) {
          toast({ title: "Playback blocked", description: describeError(err) });
        }
      }
      return;
    }

    setSoloTrack(track);
    setSoloPositionMs(0);
    setSoloBuffering(true);
    try {
      const url = await resolveStream(track.id);
      loadedStreamUrlRef.current = url;
      controller.load(url, 0);
      await controller.play();
      setSoloPlaying(true);
    } catch (err) {
      setSoloPlaying(false);
      toast({ title: "Couldn't play track", description: describeError(err) });
    } finally {
      setSoloBuffering(false);
    }
  };

  const toggleSoloPlay = async () => {
    if (!soloTrack) return;
    await playSoloTrack(soloTrack);
  };

  const seekSolo = (nextMs: number) => {
    if (!soloTrack) return;
    playerRef.current?.seekMs(nextMs);
    setSoloPositionMs(nextMs);
  };

  // --- Listen Together actions ---------------------------------------------------------------

  const handleCreateRoom = async (initialTrackId?: string | null) => {
    setRoomBusy(true);
    try {
      const controller = playerRef.current;
      controller?.pause();
      setSoloPlaying(false);
      loadedStreamUrlRef.current = "";

      const created = await listenService.createRoom(initialTrackId ?? soloTrack?.id ?? null);
      const offset = Date.parse(created.playback.serverTime) - Date.now();
      if (!Number.isNaN(offset)) clockOffsetRef.current = offset;
      setRoom(created);
      setMode("together");
      navigate(`${ROUTES.music}?room=${encodeURIComponent(created.roomId)}`, { replace: true });
    } catch (err) {
      toast({ title: "Couldn't create room", description: describeError(err) });
    } finally {
      setRoomBusy(false);
    }
  };

  const handleJoinRoom = async (e: FormEvent) => {
    e.preventDefault();
    const code = extractRoomCode(joinCodeInput);
    if (code.length < 4) return;
    setRoomBusy(true);
    try {
      playerRef.current?.pause();
      setSoloPlaying(false);
      loadedStreamUrlRef.current = "";

      const joined = await listenService.joinRoom(code);
      const offset = Date.parse(joined.playback.serverTime) - Date.now();
      if (!Number.isNaN(offset)) clockOffsetRef.current = offset;
      setRoom(joined);
      setMode("together");
      navigate(`${ROUTES.music}?room=${encodeURIComponent(joined.roomId)}`, { replace: true });
    } catch (err) {
      toast({ title: "Couldn't join room", description: describeError(err) });
    } finally {
      setRoomBusy(false);
    }
  };

  const sendRoomCommand = async (
    payload:
      | { action: "set_track"; trackId: string }
      | { action: "play"; positionMs?: number }
      | { action: "pause"; positionMs?: number }
      | { action: "seek"; positionMs: number },
  ) => {
    if (!room) return;
    try {
      const updated = await listenService.command(room.roomId, payload);
      const offset = Date.parse(updated.playback.serverTime) - Date.now();
      if (!Number.isNaN(offset)) clockOffsetRef.current = offset;
      setRoom(updated);
    } catch (err) {
      toast({ title: "Playback update failed", description: describeError(err) });
    }
  };

  const handleLeaveRoom = async () => {
    if (!room) return;
    const id = room.roomId;
    playerRef.current?.pause();
    loadedStreamUrlRef.current = "";
    realtime.leaveListenRoom(id);
    setRoom(null);
    setSearchParams({}, { replace: true });
    await listenService.leaveRoom(id).catch(() => undefined);
  };

  const handleTransferControl = async (targetUserId: string) => {
    if (!room) return;
    try {
      const updated = await listenService.transferController(room.roomId, targetUserId);
      setRoom(updated);
    } catch (err) {
      toast({ title: "Couldn't change controller", description: describeError(err) });
    }
  };

  const unlockRoomAudio = async () => {
    const controller = ensureController();
    if (!controller || !room?.track) return;
    const targetMs = roomPositionNowMs(
      room.playback,
      room.track.durationMs,
      clockOffsetRef.current,
    );
    controller.seekMs(targetMs);
    try {
      await controller.play();
      setAudioBlocked(false);
    } catch (err) {
      toast({ title: "Tap again to play audio", description: describeError(err) });
    }
  };

  const copyShare = async (kind: "code" | "link") => {
    if (!room) return;
    const text =
      kind === "code"
        ? room.roomCode
        : `${window.location.origin}${musicJoinPath(room.roomCode)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKind(kind);
      window.setTimeout(() => setCopiedKind(null), 1800);
    } catch {
      toast({ title: "Copy failed", description: text });
    }
  };

  const switchMode = (nextMode: ListenMode) => {
    if (nextMode === mode) return;
    playerRef.current?.pause();
    setSoloPlaying(false);
    loadedStreamUrlRef.current = "";
    setMode(nextMode);
  };

  const isHost = room ? room.hostUserId === me.id : false;
  const isController = room ? room.controllerUserId === me.id : false;
  const controllerParticipant = useMemo(
    () => room?.participants.find((p) => p.userId === room.controllerUserId) ?? null,
    [room],
  );

  return (
    <div className="px-4 pb-28 pt-[max(1.5rem,calc(env(safe-area-inset-top)+0.75rem))]">
      {/* Hidden shared HTML5 audio element driven by HlsAudioController */}
      <audio ref={audioRef} preload="auto" className="hidden" />

      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate(ROUTES.campus)}
            aria-label="Back to Campus"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-border/80 bg-card tap"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </button>
          <div>
            <h1 className="font-display text-[1.6rem] leading-none">Music</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Epidemic Sound previews · local prototype
            </p>
          </div>
        </div>
      </header>

      {/* Licensing scope transparency */}
      <div
        role="note"
        className="mt-3 rounded-2xl border border-border/70 bg-muted/40 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground"
      >
        <span className="font-semibold text-foreground">Local preview license:</span>{" "}
        {licensingNote ||
          "Powered by real Epidemic Sound Developer API previews (isPreviewOnly). Production streaming or commercial Listen Together requires an upgraded Partner / Enterprise agreement."}
      </div>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label="Listening mode"
        className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-muted/60 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "solo"}
          onClick={() => switchMode("solo")}
          className={cn(
            "flex min-h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors tap",
            mode === "solo"
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground",
          )}
        >
          <Headphones className="h-4 w-4" aria-hidden />
          <span>Solo Listening</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "together"}
          onClick={() => switchMode("together")}
          className={cn(
            "flex min-h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors tap",
            mode === "together"
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground",
          )}
        >
          <Radio className="h-4 w-4" aria-hidden />
          <span>Listen Together</span>
        </button>
      </div>

      {/* LISTEN TOGETHER SECTION */}
      {mode === "together" && (
        <section className="mt-4 space-y-4">
          {!room ? (
            <div className="space-y-4 rounded-3xl border border-border/80 bg-card p-4 shadow-sm">
              <div>
                <h2 className="text-base font-semibold">Start a listening room</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Create a room and share the code or link so friends hear the exact same beat.
                </p>
                <button
                  type="button"
                  disabled={roomBusy}
                  onClick={() => void handleCreateRoom(soloTrack?.id ?? null)}
                  className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-sm font-semibold text-primary-foreground tap disabled:opacity-60"
                >
                  {roomBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <Radio className="h-4 w-4" aria-hidden />
                  )}
                  <span>
                    {soloTrack
                      ? `Create room with "${soloTrack.title}"`
                      : "Create listening room"}
                  </span>
                </button>
              </div>

              <div className="border-t border-border/60 pt-4">
                <h3 className="text-sm font-semibold">Join with a code or link</h3>
                <form onSubmit={(e) => void handleJoinRoom(e)} className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value)}
                    placeholder="Room code (e.g. A7K9P2)"
                    aria-label="Room code or invite link"
                    className="min-h-11 flex-1 rounded-2xl border border-border bg-background px-3.5 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={roomBusy || joinCodeInput.trim().length < 4}
                    className="min-h-11 rounded-2xl bg-foreground px-4 text-sm font-semibold text-background tap disabled:opacity-50"
                  >
                    Join
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <>
              {/* Room header & share controls */}
              <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-muted-foreground">Room code</span>
                      <span
                        data-testid="listen-room-code"
                        className="rounded-lg bg-primary/15 px-2 py-0.5 font-mono text-sm font-bold tracking-wider text-foreground"
                      >
                        {room.roomCode}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs">
                      {rtStatus === "open" ? (
                        <>
                          <Wifi className="h-3.5 w-3.5 text-emerald-500" aria-hidden />
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Synced live
                          </span>
                        </>
                      ) : (
                        <>
                          <WifiOff className="h-3.5 w-3.5 text-amber-500" aria-hidden />
                          <span className="text-amber-600 dark:text-amber-400">
                            Reconnecting…
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void copyShare("code")}
                      className="flex min-h-9 items-center gap-1 rounded-xl border border-border bg-background px-2.5 text-xs font-medium tap"
                    >
                      {copiedKind === "code" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden />
                      )}
                      <span>Code</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyShare("link")}
                      className="flex min-h-9 items-center gap-1 rounded-xl border border-border bg-background px-2.5 text-xs font-medium tap"
                    >
                      {copiedKind === "link" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" aria-hidden />
                      )}
                      <span>Invite link</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLeaveRoom()}
                      className="min-h-9 rounded-xl border border-destructive/40 px-2.5 text-xs font-semibold text-destructive tap"
                    >
                      Leave
                    </button>
                  </div>
                </div>

                {/* Synchronized Track Player */}
                <div className="mt-4 rounded-2xl bg-muted/40 p-3.5">
                  {room.track ? (
                    <>
                      <div className="flex items-center gap-3">
                        {room.track.artworkUrl ? (
                          <img
                            src={room.track.artworkUrl}
                            alt={`${room.track.title} artwork`}
                            className="h-14 w-14 shrink-0 rounded-xl object-cover"
                          />
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-muted">
                            <Music2 className="h-6 w-6 text-muted-foreground" aria-hidden />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{room.track.title}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {room.track.artist}
                          </p>
                          <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                            Controlled by{" "}
                            <span className="font-semibold text-foreground">
                              {isController
                                ? "you"
                                : (controllerParticipant?.displayName ?? "Host")}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!isController || roomBuffering}
                          aria-label={room.playback.playing ? "Pause room track" : "Play room track"}
                          onClick={() =>
                            void sendRoomCommand({
                              action: room.playback.playing ? "pause" : "play",
                              positionMs: roomPositionMs,
                            })
                          }
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground tap disabled:opacity-45"
                        >
                          {roomBuffering ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                          ) : room.playback.playing ? (
                            <Pause className="h-4 w-4" aria-hidden />
                          ) : (
                            <Play className="h-4 w-4 translate-x-0.5" aria-hidden />
                          )}
                        </button>
                      </div>

                      {audioBlocked && room.playback.playing && (
                        <button
                          type="button"
                          onClick={() => void unlockRoomAudio()}
                          className="mt-3 flex min-h-9 w-full items-center justify-center gap-2 rounded-xl bg-amber-500/15 px-3 text-xs font-semibold text-amber-700 dark:text-amber-300"
                        >
                          <Volume2 className="h-3.5 w-3.5" aria-hidden />
                          <span>Tap to enable synced audio in this browser</span>
                        </button>
                      )}

                      <div className="mt-3">
                        <input
                          type="range"
                          min={0}
                          max={Math.max(room.track.durationMs, 1000)}
                          value={Math.min(roomPositionMs, Math.max(room.track.durationMs, 1000))}
                          disabled={!isController}
                          aria-label="Room playback position"
                          onChange={(e) => {
                            const nextMs = Number(e.target.value);
                            setRoomPositionMs(nextMs);
                            void sendRoomCommand({ action: "seek", positionMs: nextMs });
                          }}
                          className="w-full accent-primary disabled:opacity-60"
                        />
                        <div className="mt-1 flex justify-between text-[0.7rem] tabular-nums text-muted-foreground">
                          <span>{formatDuration(roomPositionMs)}</span>
                          <span>{formatDuration(room.track.durationMs)}</span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="py-4 text-center text-xs text-muted-foreground">
                      {isController
                        ? "No track playing yet — pick any track from the search results below."
                        : "Waiting for the playback controller to pick a song…"}
                    </div>
                  )}
                </div>

                {/* Real Participants */}
                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5" aria-hidden />
                      Participants ({room.participants.length})
                    </span>
                  </div>
                  <ul className="mt-2 space-y-2">
                    {room.participants.map((p) => (
                      <li
                        key={p.userId}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-border/60 bg-background/70 px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "h-2 w-2 shrink-0 rounded-full",
                                p.connected ? "bg-emerald-500" : "bg-amber-400",
                              )}
                              title={p.connected ? "Connected" : "Reconnecting"}
                            />
                            <span className="truncate text-sm font-medium">
                              {p.displayName}
                              {p.userId === me.id ? " (You)" : ""}
                            </span>
                            {p.role === "host" && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[0.65rem] font-semibold text-foreground">
                                <Crown className="h-2.5 w-2.5" aria-hidden />
                                Host
                              </span>
                            )}
                            {p.isController && (
                              <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[0.65rem] font-semibold text-emerald-700 dark:text-emerald-300">
                                Controls playback
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 pl-3.5 text-[0.7rem] text-muted-foreground">
                            {p.connected ? "Connected" : "Disconnected · waiting to reconnect"}
                          </p>
                        </div>

                        {isHost && !p.isController && (
                          <button
                            type="button"
                            onClick={() => void handleTransferControl(p.userId)}
                            className="shrink-0 rounded-xl border border-border px-2.5 py-1 text-[0.7rem] font-semibold tap"
                          >
                            Give control
                          </button>
                        )}
                        {isHost && p.isController && p.userId !== me.id && (
                          <button
                            type="button"
                            onClick={() => void handleTransferControl(me.id)}
                            className="shrink-0 rounded-xl border border-border px-2.5 py-1 text-[0.7rem] font-semibold tap"
                          >
                            Take control
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* SOLO PLAYER BAR */}
      {mode === "solo" && soloTrack && (
        <section
          aria-label="Solo player"
          className="mt-4 rounded-3xl border border-border/80 bg-card p-4 shadow-sm"
        >
          <div className="flex items-center gap-3">
            {soloTrack.artworkUrl ? (
              <img
                src={soloTrack.artworkUrl}
                alt={`${soloTrack.title} artwork`}
                className="h-14 w-14 shrink-0 rounded-xl object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-muted">
                <Music2 className="h-6 w-6 text-muted-foreground" aria-hidden />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{soloTrack.title}</p>
              <p className="truncate text-xs text-muted-foreground">{soloTrack.artist}</p>
              {soloTrack.isPreviewOnly && (
                <span className="mt-0.5 inline-block text-[0.65rem] text-muted-foreground">
                  Preview stream
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={soloBuffering}
              aria-label={soloPlaying ? "Pause" : "Play"}
              onClick={() => void toggleSoloPlay()}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground tap disabled:opacity-50"
            >
              {soloBuffering ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : soloPlaying ? (
                <Pause className="h-4 w-4" aria-hidden />
              ) : (
                <Play className="h-4 w-4 translate-x-0.5" aria-hidden />
              )}
            </button>
          </div>

          <div className="mt-3">
            <input
              type="range"
              min={0}
              max={Math.max(soloTrack.durationMs, 1000)}
              value={Math.min(soloPositionMs, Math.max(soloTrack.durationMs, 1000))}
              aria-label="Solo playback position"
              onChange={(e) => seekSolo(Number(e.target.value))}
              className="w-full accent-primary"
            />
            <div className="mt-1 flex items-center justify-between text-[0.7rem] tabular-nums text-muted-foreground">
              <span>{formatDuration(soloPositionMs)}</span>
              <button
                type="button"
                onClick={() => void handleCreateRoom(soloTrack.id)}
                className="font-semibold text-primary hover:underline"
              >
                Listen Together with this track →
              </button>
              <span>{formatDuration(soloTrack.durationMs)}</span>
            </div>
          </div>
        </section>
      )}

      {/* CATALOG SEARCH (works for both Solo Listening and picking tracks in a room) */}
      <section className="mt-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">
            {mode === "together" && room
              ? isController
                ? "Pick a track for the room"
                : "Catalog search"
              : "Search Epidemic Sound catalog"}
          </h2>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(query);
          }}
          className="mt-2 flex gap-2"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title or artist…"
              aria-label="Search songs by title or artist"
              className="min-h-11 w-full rounded-2xl border border-border bg-card pl-9 pr-3 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="min-h-11 rounded-2xl bg-primary px-4 text-sm font-semibold text-primary-foreground tap disabled:opacity-50"
          >
            {searching ? "Searching…" : "Search"}
          </button>
        </form>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {STARTER_QUERIES.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => {
                setQuery(tag);
                void runSearch(tag);
              }}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors",
                query.toLowerCase() === tag
                  ? "border-primary bg-primary/15 text-foreground"
                  : "border-border/70 bg-card text-muted-foreground",
              )}
            >
              {tag}
            </button>
          ))}
        </div>

        {searchError && (
          <div className="mt-3 rounded-2xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
            {searchError}
          </div>
        )}

        {searching && tracks.length === 0 ? (
          <div className="mt-6 flex items-center justify-center py-8 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          </div>
        ) : tracks.length === 0 && !searchError ? (
          <p className="mt-6 text-center text-xs text-muted-foreground">
            No matching tracks found. Try another title or artist.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {tracks.map((track) => {
              const activeSolo = mode === "solo" && soloTrack?.id === track.id && soloPlaying;
              const activeInRoom = mode === "together" && room?.track?.id === track.id;
              return (
                <li
                  key={track.id}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-2.5 transition-colors",
                    (activeSolo || activeInRoom) && "border-primary/60 bg-primary/5",
                  )}
                >
                  {track.artworkUrl ? (
                    <img
                      src={track.artworkUrl}
                      alt={`${track.title} artwork`}
                      className="h-12 w-12 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-muted">
                      <Music2 className="h-5 w-5 text-muted-foreground" aria-hidden />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{track.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{track.artist}</p>
                    <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                      {formatDuration(track.durationMs)}
                      {track.bpm ? ` · ${track.bpm} BPM` : ""}
                      {track.genres[0] ? ` · ${track.genres[0]}` : ""}
                    </p>
                  </div>

                  {mode === "solo" ? (
                    <button
                      type="button"
                      onClick={() => void playSoloTrack(track)}
                      aria-label={activeSolo ? `Pause ${track.title}` : `Play ${track.title}`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground tap"
                    >
                      {activeSolo ? (
                        <Pause className="h-4 w-4" aria-hidden />
                      ) : (
                        <Play className="h-4 w-4 translate-x-0.5" aria-hidden />
                      )}
                    </button>
                  ) : room ? (
                    isController ? (
                      <button
                        type="button"
                        onClick={() =>
                          void sendRoomCommand({ action: "set_track", trackId: track.id })
                        }
                        className="shrink-0 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground tap"
                      >
                        {activeInRoom ? "Playing" : "Play in room"}
                      </button>
                    ) : null
                  ) : (
                    <button
                      type="button"
                      disabled={roomBusy}
                      onClick={() => void handleCreateRoom(track.id)}
                      className="shrink-0 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold tap"
                    >
                      Start room
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
