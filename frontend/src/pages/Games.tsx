import {
  Award,
  Check,
  Flame,
  Gamepad2,
  History,
  KeyRound,
  Plus,
  Sparkles,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { gameRoomPath } from "@/app/routes";
import { Avatar } from "@/components/campus/Avatar";
import { GameArtwork } from "@/components/games/GameArtwork";
import { GAME_CATALOG, gameInfo } from "@/components/games/gameCatalog";
import { PlayerProfileSheet } from "@/components/games/PlayerProfileSheet";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { EmptyState, PageError, Skeleton } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import {
  campusGamesService,
  realtime,
  type CampusGameType,
  type FriendOnlineDto,
  type GamesLobbyDto,
  type RoomVisibility,
} from "@/services";
import { describeError } from "@/services/api";
import { useSignedInUser } from "@/state/useApp";

type LobbyTab = "play" | "friends" | "ranks" | "stats";

export default function Games() {
  const user = useSignedInUser();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [lobby, setLobby] = useState<GamesLobbyDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<LobbyTab>("play");
  const [roomCode, setRoomCode] = useState("");
  const [joiningCode, setJoiningCode] = useState(false);

  const [creatingFor, setCreatingFor] = useState<CampusGameType | null>(null);
  const [createVisibility, setCreateVisibility] = useState<RoomVisibility>("private");
  const [createMaxPlayers, setCreateMaxPlayers] = useState<number>(4);
  const [submittingCreate, setSubmittingCreate] = useState(false);

  const [invitingFriend, setInvitingFriend] = useState<FriendOnlineDto | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);

  const loadLobby = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await campusGamesService.lobby(signal);
      setLobby(data);
      setError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setError(describeError(err));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadLobby(controller.signal);
    return () => controller.abort();
  }, [loadLobby]);

  useEffect(
    () =>
      realtime.on((ev) => {
        if (
          ev.type === "campus_game:invite" ||
          ev.type === "campus_game:invite:accepted" ||
          ev.type === "campus_game:invite:declined" ||
          ev.type === "campus_game:state" ||
          ev.type === "ready"
        ) {
          void loadLobby();
        }
      }),
    [loadLobby],
  );

  const openCreateModal = (type: CampusGameType) => {
    const info = gameInfo(type);
    setCreatingFor(type);
    setCreateMaxPlayers(info.maxPlayers);
    setCreateVisibility("private");
  };

  const handleCreateRoom = async () => {
    if (!creatingFor) return;
    setSubmittingCreate(true);
    try {
      const room = await campusGamesService.createRoom({
        gameType: creatingFor,
        visibility: createVisibility,
        maxPlayers: createMaxPlayers,
      });
      setCreatingFor(null);
      navigate(gameRoomPath(room.id));
    } catch (err) {
      toast({ title: "Couldn't create room", description: describeError(err) });
    } finally {
      setSubmittingCreate(false);
    }
  };

  const handleJoinCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = roomCode.trim().toUpperCase();
    if (cleaned.length < 4) return;
    setJoiningCode(true);
    try {
      const room = await campusGamesService.joinByCode(cleaned);
      navigate(gameRoomPath(room.id));
    } catch (err) {
      toast({ title: "Couldn't join room", description: describeError(err) });
    } finally {
      setJoiningCode(false);
    }
  };

  const handleQuickInvite = async (gameType: CampusGameType) => {
    if (!invitingFriend) return;
    try {
      const room = await campusGamesService.quickInvite(gameType, invitingFriend.person.publicId);
      setInvitingFriend(null);
      toast({
        title: `Invited ${invitingFriend.person.name.split(" ")[0]}`,
        description: `Room ${room.roomCode} is ready.`,
      });
      navigate(gameRoomPath(room.id));
    } catch (err) {
      toast({ title: "Couldn't send invite", description: describeError(err) });
    }
  };

  const handleAcceptInvite = async (inviteId: string) => {
    try {
      const room = await campusGamesService.acceptInvite(inviteId);
      navigate(gameRoomPath(room.id));
    } catch (err) {
      toast({ title: "Couldn't join room", description: describeError(err) });
      void loadLobby();
    }
  };

  const handleDeclineInvite = async (inviteId: string) => {
    try {
      await campusGamesService.declineInvite(inviteId);
      void loadLobby();
    } catch {
      void loadLobby();
    }
  };

  const handleJoinOpenRoom = async (roomId: string) => {
    try {
      const room = await campusGamesService.joinById(roomId);
      navigate(gameRoomPath(room.id));
    } catch (err) {
      toast({ title: "Couldn't join room", description: describeError(err) });
      void loadLobby();
    }
  };

  const inviteCount = lobby?.incomingInvites.length ?? 0;

  return (
    <div className="px-4 pt-[max(1.5rem,calc(env(safe-area-inset-top)+0.75rem))] pb-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.75rem] leading-none">Campus Games</h1>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {user.college.name} · Play live with friends &amp; campus
          </p>
        </div>
        {lobby && (
          <button
            type="button"
            onClick={() => setTab("stats")}
            className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-xs font-semibold ring-1 ring-border card-shadow tap"
          >
            <Trophy className="h-3.5 w-3.5 text-primary" aria-hidden />
            <span className="tabular-nums">{lobby.stats.totalPoints} pts</span>
          </button>
        )}
      </header>

      {/* Join by room code */}
      <form onSubmit={(e) => void handleJoinCode(e)} className="mt-4 flex gap-2">
        <div className="relative flex-1">
          <KeyRound
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="text"
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
            placeholder="Enter room code (e.g. CC4K9M)"
            maxLength={8}
            aria-label="Room code"
            className="h-11 w-full rounded-2xl bg-card pl-9 pr-3 text-sm font-medium tracking-wider uppercase ring-1 ring-border outline-hidden focus:ring-2 focus:ring-primary"
          />
        </div>
        <button
          type="submit"
          disabled={joiningCode || roomCode.trim().length < 4}
          className="h-11 shrink-0 rounded-2xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50 tap"
        >
          {joiningCode ? "Joining…" : "Join"}
        </button>
      </form>

      {/* Active match reconnect banner */}
      {lobby?.activeRoom && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-[1.25rem] bg-primary/15 p-3.5 ring-1 ring-primary/35">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              {lobby.activeRoom.status === "playing" ? "Match in Progress" : "Waiting Room Open"}
            </p>
            <p className="truncate text-sm font-semibold">
              {gameInfo(lobby.activeRoom.gameType).title} · Room {lobby.activeRoom.roomCode}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate(gameRoomPath(lobby.activeRoom!.roomId))}
            className="shrink-0 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground tap"
          >
            Rejoin
          </button>
        </div>
      )}

      {/* Pending Invitations */}
      {lobby && lobby.incomingInvites.length > 0 && (
        <section aria-label="Game invitations" className="mt-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Invitations ({inviteCount})
          </p>
          {lobby.incomingInvites.map((inv) => (
            <div
              key={inv.id}
              className="flex items-center gap-3 rounded-[1.25rem] bg-card p-3 ring-1 ring-border card-shadow"
            >
              <Avatar
                person={{
                  publicId: inv.fromPerson.publicId,
                  name: inv.fromPerson.name,
                  photoUrl: inv.fromPerson.photoUrl ?? null,
                }}
                className="h-10 w-10 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{inv.fromPerson.name}</p>
                <p className="text-xs text-muted-foreground">
                  {gameInfo(inv.gameType).title} · Code {inv.roomCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleDeclineInvite(inv.id)}
                aria-label="Decline invite"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground tap"
              >
                <X className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void handleAcceptInvite(inv.id)}
                className="flex h-9 items-center gap-1 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground tap"
              >
                <Check className="h-3.5 w-3.5" aria-hidden />
                Play
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Sub-navigation tabs */}
      <div
        role="tablist"
        aria-label="Games Lobby sections"
        className="mt-5 grid grid-cols-4 gap-1.5 rounded-2xl bg-muted/70 p-1"
      >
        {(
          [
            { id: "play", label: "Games", icon: Gamepad2 },
            { id: "friends", label: "Friends", icon: Users },
            { id: "ranks", label: "Ranks", icon: Trophy },
            { id: "stats", label: "History", icon: History },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={cn(
                "flex min-h-9 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-all tap",
                active ? "bg-card text-foreground shadow-xs" : "text-muted-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {lobby === null && error === null ? (
        <div className="mt-5 space-y-3" role="status" aria-label="Loading Campus Games">
          <Skeleton className="h-28 w-full rounded-[1.4rem]" />
          <Skeleton className="h-28 w-full rounded-[1.4rem]" />
          <Skeleton className="h-28 w-full rounded-[1.4rem]" />
        </div>
      ) : error !== null && lobby === null ? (
        <PageError message={error} onRetry={() => void loadLobby()} className="mt-8" />
      ) : (
        lobby && (
          <div className="mt-4">
            {tab === "play" && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {GAME_CATALOG.map((game) => (
                    <div
                      key={game.type}
                      className={cn(
                        "flex flex-col justify-between rounded-[1.4rem] border bg-gradient-to-br p-4 card-shadow",
                        game.accent,
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <GameArtwork type={game.type} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h2 className="font-display text-lg leading-tight">{game.title}</h2>
                            <span className="rounded-full bg-background/70 px-2 py-0.5 text-[0.68rem] font-semibold">
                              {game.badge}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-snug text-muted-foreground">
                            {game.tagline}
                          </p>
                        </div>
                      </div>
                      <div className="mt-4 flex items-center justify-between gap-2">
                        <span className="text-[0.72rem] font-medium text-muted-foreground">
                          {game.playersLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => openCreateModal(game.type)}
                          className="flex min-h-9 items-center gap-1 rounded-full bg-foreground px-3.5 text-xs font-semibold text-background tap"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden />
                          Create Room
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Open Campus Rooms */}
                <section>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Open Rooms on Campus
                    </h3>
                    <span className="text-xs text-muted-foreground">{lobby.openRooms.length}</span>
                  </div>
                  {lobby.openRooms.length === 0 ? (
                    <div className="rounded-[1.25rem] bg-card p-4 text-center text-xs text-muted-foreground ring-1 ring-border">
                      No open campus rooms right now. Create a public room or invite a friend!
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {lobby.openRooms.map((rm) => (
                        <li
                          key={rm.id}
                          className="flex items-center gap-3 rounded-[1.25rem] bg-card p-3 ring-1 ring-border"
                        >
                          <GameArtwork type={rm.gameType} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">
                              {gameInfo(rm.gameType).title} · {rm.host.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {rm.playerCount}/{rm.maxPlayers} players · Code {rm.roomCode}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleJoinOpenRoom(rm.id)}
                            className="rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground tap"
                          >
                            Join
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}

            {tab === "friends" && (
              <section>
                {lobby.friendsOnline.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="No friends matched yet"
                    body="Match with students in Discover or share a private room code with anyone on campus."
                  />
                ) : (
                  <ul className="space-y-2">
                    {lobby.friendsOnline.map((friend) => (
                      <li
                        key={friend.person.publicId}
                        className="flex items-center gap-3 rounded-[1.25rem] bg-card p-3 ring-1 ring-border"
                      >
                        <button
                          type="button"
                          onClick={() => setProfileId(friend.person.publicId)}
                          className="relative shrink-0"
                          aria-label={`View ${friend.person.name}'s profile`}
                        >
                          <Avatar
                            person={{
                              publicId: friend.person.publicId,
                              name: friend.person.name,
                              photoUrl: friend.person.photoUrl ?? null,
                            }}
                            className="h-11 w-11"
                          />
                          <span
                            className={cn(
                              "absolute bottom-0 right-0 h-3 w-3 rounded-full ring-2 ring-card",
                              friend.presence === "online"
                                ? "bg-success"
                                : friend.presence === "away"
                                  ? "bg-amber-400"
                                  : "bg-muted-foreground/40",
                            )}
                            title={friend.presence}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setProfileId(friend.person.publicId)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate text-sm font-semibold">{friend.person.name}</p>
                          <p className="text-xs capitalize text-muted-foreground">
                            {friend.presence === "online" ? "Online now" : friend.presence}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => setInvitingFriend(friend)}
                          className="rounded-full bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground tap"
                        >
                          Invite
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {tab === "ranks" && (
              <section>
                {lobby.leaderboard.length === 0 ? (
                  <EmptyState
                    icon={Trophy}
                    title="Leaderboard is warming up"
                    body="Finish a match of Ludo, Chess, Quiz Battle, or Word Battle to claim the top campus spot."
                  />
                ) : (
                  <ul className="space-y-2">
                    {lobby.leaderboard.map((entry) => (
                      <li key={entry.person.publicId}>
                        <button
                          type="button"
                          onClick={() => setProfileId(entry.person.publicId)}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-[1.25rem] p-3 text-left ring-1 transition-colors tap",
                            entry.isMe
                              ? "bg-primary/12 ring-primary/40"
                              : "bg-card ring-border hover:bg-muted/40",
                          )}
                        >
                          <span
                            className={cn(
                              "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                              entry.rank === 1
                                ? "bg-amber-400 text-black"
                                : entry.rank === 2
                                  ? "bg-slate-300 text-black"
                                  : entry.rank === 3
                                    ? "bg-amber-700 text-white"
                                    : "bg-muted text-muted-foreground",
                            )}
                          >
                            {entry.rank}
                          </span>
                          <Avatar
                            person={{
                              publicId: entry.person.publicId,
                              name: entry.person.name,
                              photoUrl: entry.person.photoUrl ?? null,
                            }}
                            className="h-10 w-10 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">
                              {entry.person.name} {entry.isMe && "(You)"}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {entry.wins}W · {entry.gamesPlayed} games
                              {entry.currentStreak >= 2 && ` · ${entry.currentStreak}🔥`}
                            </p>
                          </div>
                          <span className="font-display text-sm tabular-nums text-primary">
                            {entry.totalPoints}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {tab === "stats" && (
              <div className="space-y-5">
                {/* Summary grid */}
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="rounded-2xl bg-card p-3 ring-1 ring-border">
                    <p className="font-display text-xl tabular-nums">{lobby.stats.wins}</p>
                    <p className="text-[0.7rem] text-muted-foreground">Wins</p>
                  </div>
                  <div className="rounded-2xl bg-card p-3 ring-1 ring-border">
                    <p className="font-display text-xl tabular-nums">{lobby.stats.losses}</p>
                    <p className="text-[0.7rem] text-muted-foreground">Losses</p>
                  </div>
                  <div className="rounded-2xl bg-card p-3 ring-1 ring-border">
                    <p className="font-display text-xl tabular-nums">{lobby.stats.draws}</p>
                    <p className="text-[0.7rem] text-muted-foreground">Draws</p>
                  </div>
                  <div className="rounded-2xl bg-card p-3 ring-1 ring-border">
                    <p className="flex items-center justify-center gap-0.5 font-display text-xl tabular-nums">
                      <Flame className="h-4 w-4 text-amber-500" aria-hidden />
                      {lobby.stats.bestStreak}
                    </p>
                    <p className="text-[0.7rem] text-muted-foreground">Best Streak</p>
                  </div>
                </div>

                {/* Achievements */}
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Achievements ({lobby.stats.achievements.length})
                  </h3>
                  {lobby.stats.achievements.length === 0 ? (
                    <div className="rounded-2xl bg-card p-4 text-center text-xs text-muted-foreground ring-1 ring-border">
                      Play a match to unlock your first achievement badge.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {lobby.stats.achievements.map((ach) => (
                        <div
                          key={ach.id}
                          className="flex items-center gap-2 rounded-2xl bg-card px-3 py-2 ring-1 ring-border"
                        >
                          <Award className="h-4 w-4 text-primary" aria-hidden />
                          <div>
                            <p className="text-xs font-semibold">{ach.title}</p>
                            <p className="text-[0.68rem] text-muted-foreground">{ach.description}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Recent Matches */}
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Recent Matches
                  </h3>
                  {lobby.recentMatches.length === 0 ? (
                    <div className="rounded-2xl bg-card p-4 text-center text-xs text-muted-foreground ring-1 ring-border">
                      No completed matches yet.
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {lobby.recentMatches.map((match) => (
                        <li
                          key={match.roomId}
                          className="flex items-center gap-3 rounded-[1.25rem] bg-card p-3 ring-1 ring-border"
                        >
                          <GameArtwork type={match.gameType} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">
                              {gameInfo(match.gameType).title}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              vs{" "}
                              {match.opponents.map((o) => o.name.split(" ")[0]).join(", ") ||
                                "Campus player"}
                            </p>
                          </div>
                          <div className="text-right">
                            <span
                              className={cn(
                                "inline-block rounded-full px-2 py-0.5 text-[0.68rem] font-bold uppercase",
                                match.result === "win"
                                  ? "bg-success/15 text-success"
                                  : match.result === "draw"
                                    ? "bg-amber-500/15 text-amber-600"
                                    : "bg-muted text-muted-foreground",
                              )}
                            >
                              {match.result ?? "Done"}
                            </span>
                            <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                              {match.score} pts
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}
          </div>
        )
      )}

      {/* Create Room Sheet */}
      <BottomSheet
        open={creatingFor !== null}
        onClose={() => setCreatingFor(null)}
        title={creatingFor ? `Create ${gameInfo(creatingFor).title} Room` : "Create Room"}
      >
        {creatingFor && (
          <div className="space-y-4 pb-2">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Room Privacy
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "private", label: "Private Code" },
                    { id: "friends", label: "Friends" },
                    { id: "campus", label: "Campus Open" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCreateVisibility(opt.id)}
                    className={cn(
                      "rounded-xl py-2.5 text-xs font-semibold ring-1 transition-all tap",
                      createVisibility === opt.id
                        ? "bg-primary text-primary-foreground ring-primary"
                        : "bg-muted/50 text-foreground ring-border",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {gameInfo(creatingFor).maxPlayers > 2 && (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Players
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {[2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setCreateMaxPlayers(count)}
                      className={cn(
                        "rounded-xl py-2.5 text-xs font-semibold ring-1 transition-all tap",
                        createMaxPlayers === count
                          ? "bg-primary text-primary-foreground ring-primary"
                          : "bg-muted/50 text-foreground ring-border",
                      )}
                    >
                      {count} Players
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={submittingCreate}
              onClick={() => void handleCreateRoom()}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-60 tap"
            >
              <Sparkles className="h-4 w-4" aria-hidden />
              {submittingCreate ? "Creating Room…" : "Open Room"}
            </button>
          </div>
        )}
      </BottomSheet>

      {/* Invite Friend Sheet */}
      <BottomSheet
        open={invitingFriend !== null}
        onClose={() => setInvitingFriend(null)}
        title={
          invitingFriend ? `Challenge ${invitingFriend.person.name.split(" ")[0]}` : "Challenge"
        }
      >
        <div className="grid grid-cols-2 gap-2.5 pb-2">
          {GAME_CATALOG.map((g) => (
            <button
              key={g.type}
              type="button"
              onClick={() => void handleQuickInvite(g.type)}
              className="flex items-center gap-2.5 rounded-2xl bg-muted/60 p-3 text-left ring-1 ring-border hover:bg-muted tap"
            >
              <GameArtwork type={g.type} />
              <div>
                <p className="text-sm font-semibold">{g.title}</p>
                <p className="text-[0.7rem] text-muted-foreground">{g.playersLabel}</p>
              </div>
            </button>
          ))}
        </div>
      </BottomSheet>

      <PlayerProfileSheet publicId={profileId} onClose={() => setProfileId(null)} />
    </div>
  );
}
