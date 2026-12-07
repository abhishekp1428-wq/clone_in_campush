import { Award, Flame, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/campus/Avatar";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Skeleton } from "@/components/ui/Feedback";
import { campusGamesService, type PlayerGameProfileDto } from "@/services";
import { describeError } from "@/services/api";
import { gameInfo } from "./gameCatalog";

export function PlayerProfileSheet({
  publicId,
  onClose,
}: {
  publicId: string | null;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<PlayerGameProfileDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!publicId) return;
    setProfile(null);
    setError(null);
    const controller = new AbortController();
    campusGamesService
      .playerProfile(publicId, controller.signal)
      .then(setProfile)
      .catch((err) => {
        if (!controller.signal.aborted) setError(describeError(err));
      });
    return () => controller.abort();
  }, [publicId]);

  return (
    <BottomSheet open={publicId !== null} onClose={onClose} title="Player Profile">
      {error ? (
        <p className="py-6 text-center text-sm text-destructive">{error}</p>
      ) : !profile ? (
        <div className="space-y-3 py-2">
          <div className="flex items-center gap-3">
            <Skeleton className="h-14 w-14 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      ) : (
        <div className="space-y-4 pb-2">
          <div className="flex items-center gap-3.5">
            <Avatar
              person={{
                publicId: profile.person.publicId,
                name: profile.person.name,
                photoUrl: profile.person.photoUrl ?? null,
              }}
              className="h-14 w-14 text-lg"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-xl">{profile.person.name}</p>
              <p className="text-xs text-muted-foreground">
                {profile.stats.gamesPlayed} matches · {profile.stats.totalPoints} pts
              </p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 text-center">
            <StatBox label="Wins" value={profile.stats.wins} icon={Trophy} />
            <StatBox label="Losses" value={profile.stats.losses} />
            <StatBox label="Draws" value={profile.stats.draws} />
            <StatBox label="Best Streak" value={profile.stats.bestStreak} icon={Flame} />
          </div>

          {profile.stats.achievements.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Achievements
              </p>
              <div className="flex flex-wrap gap-1.5">
                {profile.stats.achievements.map((ach) => (
                  <span
                    key={ach.id}
                    className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-medium text-foreground"
                    title={ach.description}
                  >
                    <Award className="h-3.5 w-3.5 text-primary" aria-hidden />
                    {ach.title}
                  </span>
                ))}
              </div>
            </div>
          )}

          {profile.recentMatches.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Recent Matches
              </p>
              <ul className="space-y-1.5">
                {profile.recentMatches.slice(0, 5).map((match) => (
                  <li
                    key={match.roomId}
                    className="flex items-center justify-between rounded-xl bg-muted/60 px-3 py-2 text-xs"
                  >
                    <span className="font-medium">{gameInfo(match.gameType).title}</span>
                    <span className="text-muted-foreground">
                      {match.result?.toUpperCase() ?? "DONE"} · {match.score} pts
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </BottomSheet>
  );
}

function StatBox({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon?: typeof Trophy;
}) {
  return (
    <div className="rounded-2xl bg-muted/60 px-2 py-2.5">
      <p className="flex items-center justify-center gap-1 font-display text-lg tabular-nums">
        {Icon && <Icon className="h-3.5 w-3.5 text-primary" aria-hidden />}
        {value}
      </p>
      <p className="text-[0.7rem] text-muted-foreground">{label}</p>
    </div>
  );
}
