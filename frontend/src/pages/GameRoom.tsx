import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Play,
  Send,
  UserPlus,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { gameRoomPath, ROUTES } from "@/app/routes";
import { Avatar } from "@/components/campus/Avatar";
import { ChessBoard } from "@/components/games/ChessBoard";
import { gameInfo } from "@/components/games/gameCatalog";
import { LudoBoard } from "@/components/games/LudoBoard";
import { MatchResultCard } from "@/components/games/MatchResultCard";
import { PlayerProfileSheet } from "@/components/games/PlayerProfileSheet";
import { QuizBattleArena } from "@/components/games/QuizBattleArena";
import { WordBattleArena } from "@/components/games/WordBattleArena";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { PageError, Skeleton } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import {
  campusGamesService,
  realtime,
  type ChessState,
  type FriendOnlineDto,
  type GameRoomDto,
  type LudoState,
  type QuizState,
  type WordBattleState,
} from "@/services";
import { describeError } from "@/services/api";

const POLL_MS = 4_000;

export default function GameRoom() {
  const { roomId = "" } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [room, setRoom] = useState<GameRoomDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wordError, setWordError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [friends, setFriends] = useState<FriendOnlineDto[]>([]);
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());
  const [profileId, setProfileId] = useState<string | null>(null);
  const [creatingRematch, setCreatingRematch] = useState(false);
  const [wsStatus, setWsStatus] = useState(() => realtime.status);

  const latestVersion = useRef(0);

  const applyRoom = useCallback((next: GameRoomDto) => {
    if (next.version < latestVersion.current) return;
    latestVersion.current = next.version;
    setRoom(next);
    setError(null);
  }, []);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      if (!roomId) return;
      try {
        const data = await campusGamesService.room(roomId, signal);
        applyRoom(data);
      } catch (err) {
        if (signal?.aborted) return;
        setError(describeError(err));
      }
    },
    [applyRoom, roomId],
  );

  useEffect(() => {
    latestVersion.current = 0;
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => realtime.onStatus(setWsStatus), []);

  useEffect(
    () =>
      realtime.on((ev) => {
        if (ev.type === "campus_game:state" && ev.roomId === roomId) {
          void refresh();
        } else if (ev.type === "campus_game:room" && ev.room.id === roomId) {
          applyRoom(ev.room);
        } else if (ev.type === "ready") {
          void refresh();
        }
      }),
    [applyRoom, refresh, roomId],
  );

  const active = room?.status === "waiting" || room?.status === "playing";
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, refresh]);

  const sendAction = async (action: string, payload: Record<string, unknown> = {}) => {
    if (!room) return;
    setBusy(true);
    setWordError(null);
    try {
      const updated = await campusGamesService.action(room.id, action, payload);
      applyRoom(updated);
    } catch (err) {
      const msg = describeError(err);
      if (room.gameType === "word_battle" && action === "submit_word") {
        setWordError(msg);
      } else {
        toast({ title: "Action failed", description: msg });
      }
      void refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async () => {
    if (!room) return;
    setBusy(true);
    try {
      applyRoom(await campusGamesService.start(room.id));
    } catch (err) {
      toast({ title: "Couldn't start match", description: describeError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    if (room && (room.status === "waiting" || room.status === "playing")) {
      try {
        await campusGamesService.leave(room.id);
      } catch {
        // leave anyway
      }
    }
    navigate(ROUTES.games);
  };

  const handleCopyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast({ title: "Room Code", description: room.roomCode });
    }
  };

  const openInviteSheet = async () => {
    setInviting(true);
    try {
      const lobby = await campusGamesService.lobby();
      setFriends(lobby.friendsOnline);
    } catch (err) {
      toast({ title: "Couldn't load friends", description: describeError(err) });
    }
  };

  const handleInviteFriend = async (toPublicId: string) => {
    if (!room) return;
    try {
      await campusGamesService.sendInvite(room.id, toPublicId);
      setSentTo((prev) => new Set(prev).add(toPublicId));
      toast({ title: "Invite sent!" });
    } catch (err) {
      toast({ title: "Couldn't invite", description: describeError(err) });
    }
  };

  const handlePlayAgain = async () => {
    if (!room) return;
    setCreatingRematch(true);
    try {
      const fresh = await campusGamesService.createRoom({
        gameType: room.gameType,
        visibility: room.visibility,
        maxPlayers: room.maxPlayers,
      });
      navigate(gameRoomPath(fresh.id));
    } catch (err) {
      toast({ title: "Couldn't create new room", description: describeError(err) });
    } finally {
      setCreatingRematch(false);
    }
  };

  const me = room?.players.find((p) => p.isMe);
  const isHost = Boolean(me?.isHost);

  return (
    <div className="mx-auto flex min-h-app w-full max-w-md flex-col px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 pb-3">
        <button
          type="button"
          onClick={() => void handleLeave()}
          aria-label="Leave room"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-card ring-1 ring-border tap"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <div className="min-w-0 text-center">
          <p className="truncate font-display text-lg leading-tight">
            {room ? gameInfo(room.gameType).title : "Game Room"}
          </p>
          {room && (
            <p className="text-[0.7rem] font-medium tracking-wider text-muted-foreground uppercase">
              Code {room.roomCode}
            </p>
          )}
        </div>

        <span
          className={cn(
            "flex h-9 items-center gap-1 rounded-full px-2.5 text-[0.7rem] font-semibold ring-1",
            wsStatus === "open"
              ? "bg-success/10 text-success ring-success/25"
              : "bg-amber-500/10 text-amber-600 ring-amber-500/25",
          )}
          title={`Realtime: ${wsStatus}`}
        >
          {wsStatus === "open" ? (
            <Wifi className="h-3.5 w-3.5" aria-hidden />
          ) : (
            <WifiOff className="h-3.5 w-3.5" aria-hidden />
          )}
          <span>{wsStatus === "open" ? "Live" : "Sync"}</span>
        </span>
      </header>

      {room === null && error === null ? (
        <div className="mt-8 space-y-4" role="status" aria-label="Loading game room">
          <Skeleton className="h-44 w-full rounded-[1.6rem]" />
          <Skeleton className="h-14 w-full rounded-2xl" />
        </div>
      ) : error !== null && room === null ? (
        <PageError message={error} onRetry={() => void refresh()} className="mt-10" />
      ) : (
        room && (
          <main className="flex-1 space-y-4">
            {room.status === "waiting" && (
              <div className="space-y-4">
                {/* Room code share card */}
                <div className="rounded-[1.6rem] bg-card p-5 text-center ring-1 ring-border card-shadow">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Room Code
                  </p>
                  <p className="mt-1 font-display text-4xl tracking-[0.18em] text-primary">
                    {room.roomCode}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Share this code with campus friends to join
                  </p>
                  <div className="mt-4 flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyCode()}
                      className="flex min-h-10 items-center gap-1.5 rounded-full bg-muted px-4 text-xs font-semibold tap"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-success" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copied ? "Copied!" : "Copy Code"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void openInviteSheet()}
                      className="flex min-h-10 items-center gap-1.5 rounded-full bg-primary/15 px-4 text-xs font-semibold text-primary tap"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Invite Friend
                    </button>
                  </div>
                </div>

                {/* Seated players */}
                <section className="rounded-[1.6rem] bg-card p-4 ring-1 ring-border">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Players ({room.players.length}/{room.maxPlayers})
                    </h2>
                    <span className="text-xs text-muted-foreground capitalize">
                      {room.visibility}
                    </span>
                  </div>

                  <ul className="space-y-2">
                    {Array.from({ length: room.maxPlayers }, (_, seat) => {
                      const player = room.players.find((p) => p.seat === seat);
                      if (!player) {
                        return (
                          <li
                            key={seat}
                            className="flex h-13 items-center justify-center rounded-2xl border border-dashed border-border text-xs text-muted-foreground"
                          >
                            Waiting for player…
                          </li>
                        );
                      }
                      return (
                        <li key={player.publicId}>
                          <button
                            type="button"
                            onClick={() => setProfileId(player.publicId)}
                            className="flex w-full items-center gap-3 rounded-2xl bg-muted/50 p-2.5 text-left"
                          >
                            <Avatar
                              person={{
                                publicId: player.publicId,
                                name: player.name,
                                photoUrl: player.photoUrl ?? null,
                              }}
                              className="h-9 w-9 shrink-0"
                            />
                            <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                              {player.name} {player.isMe && "(You)"}
                            </span>
                            {player.isHost && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[0.68rem] font-semibold text-amber-600">
                                <Crown className="h-3 w-3" aria-hidden />
                                Host
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>

                {/* Start / Wait */}
                {isHost ? (
                  <button
                    type="button"
                    disabled={busy || room.players.length < 2}
                    onClick={() => void handleStart()}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50 tap"
                  >
                    <Play className="h-4 w-4" aria-hidden />
                    {room.players.length < 2 ? "Waiting for at least 2 players…" : "Start Match"}
                  </button>
                ) : (
                  <p className="py-2 text-center text-xs text-muted-foreground">
                    Waiting for the host to start the match…
                  </p>
                )}
              </div>
            )}

            {room.status === "playing" && me && (
              <>
                {room.gameType === "ludo" && (
                  <LudoBoard
                    state={room.state as unknown as LudoState}
                    players={room.players}
                    myPublicId={me.publicId}
                    busy={busy}
                    onRoll={() => void sendAction("roll")}
                    onMove={(tokenIndex) => void sendAction("move", { tokenIndex })}
                  />
                )}
                {room.gameType === "chess" && (
                  <ChessBoard
                    state={room.state as unknown as ChessState}
                    players={room.players}
                    myPublicId={me.publicId}
                    busy={busy}
                    onMove={(from, to, promotion) =>
                      void sendAction("move", promotion ? { from, to, promotion } : { from, to })
                    }
                    onResign={() => void sendAction("resign")}
                    onOfferDraw={() => void sendAction("draw_offer")}
                    onAcceptDraw={() => void sendAction("draw_accept")}
                  />
                )}
                {room.gameType === "quiz_battle" && (
                  <QuizBattleArena
                    state={room.state as unknown as QuizState}
                    players={room.players}
                    myPublicId={me.publicId}
                    busy={busy}
                    onAnswer={(choice) => void sendAction("answer", { choice })}
                    onNextRound={() => void sendAction("next_round")}
                    onSync={() => void sendAction("sync")}
                  />
                )}
                {room.gameType === "word_battle" && (
                  <WordBattleArena
                    state={room.state as unknown as WordBattleState}
                    players={room.players}
                    busy={busy}
                    wordError={wordError}
                    onSubmitWord={(word) => void sendAction("submit_word", { word })}
                    onNextRound={() => void sendAction("next_round")}
                    onSync={() => void sendAction("sync")}
                  />
                )}
              </>
            )}

            {room.status === "finished" && (
              <MatchResultCard
                room={room}
                onPlayAgain={() => void handlePlayAgain()}
                onBackToLobby={() => navigate(ROUTES.games)}
                creatingRematch={creatingRematch}
              />
            )}

            {room.status === "cancelled" && (
              <div className="rounded-[1.6rem] bg-card p-6 text-center ring-1 ring-border">
                <p className="font-display text-xl">Room Closed</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  This waiting room was closed before the match began.
                </p>
                <button
                  type="button"
                  onClick={() => navigate(ROUTES.games)}
                  className="mt-4 min-h-11 rounded-full bg-primary px-6 text-xs font-semibold text-primary-foreground tap"
                >
                  Back to Games
                </button>
              </div>
            )}
          </main>
        )
      )}

      {/* Invite Friends Sheet */}
      <BottomSheet open={inviting} onClose={() => setInviting(false)} title="Invite Friends">
        {friends.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No matched friends available right now — share your room code {room?.roomCode} instead!
          </p>
        ) : (
          <ul className="space-y-2 pb-2">
            {friends.map((f) => {
              const invited = sentTo.has(f.person.publicId);
              const alreadySeated = room?.players.some((p) => p.publicId === f.person.publicId);
              return (
                <li
                  key={f.person.publicId}
                  className="flex items-center gap-3 rounded-2xl bg-muted/50 p-2.5"
                >
                  <Avatar
                    person={{
                      publicId: f.person.publicId,
                      name: f.person.name,
                      photoUrl: f.person.photoUrl ?? null,
                    }}
                    className="h-9 w-9 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{f.person.name}</p>
                    <p className="text-[0.7rem] capitalize text-muted-foreground">{f.presence}</p>
                  </div>
                  <button
                    type="button"
                    disabled={invited || alreadySeated}
                    onClick={() => void handleInviteFriend(f.person.publicId)}
                    className="flex min-h-9 items-center gap-1 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50 tap"
                  >
                    <Send className="h-3 w-3" aria-hidden />
                    {alreadySeated ? "In Room" : invited ? "Sent" : "Invite"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </BottomSheet>

      <PlayerProfileSheet publicId={profileId} onClose={() => setProfileId(null)} />
    </div>
  );
}
