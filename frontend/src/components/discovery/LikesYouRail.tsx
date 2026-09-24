import { Heart } from "lucide-react";
import { Verified } from "@/components/ui/Bits";
import { Photo } from "@/components/ui/Photo";
import type { DiscoveryProfile } from "@/types";

interface LikesYouRailProps {
  profiles: readonly DiscoveryProfile[];
  onOpen: (profile: DiscoveryProfile) => void;
}

/**
 * People who already liked the viewer, at the top of Matches. Tapping opens
 * their profile; liking them back there makes it a match straight away.
 *
 * Deliberately not using framer `layout` animations here: layout projection
 * re-measures every item (with forced reflows) on each re-render, which cost
 * more than a frame per update on mid-range phones.
 */
export function LikesYouRail({ profiles, onOpen }: LikesYouRailProps) {
  if (profiles.length === 0) return null;
  const count = profiles.length;

  return (
    <section className="mt-6" aria-labelledby="likes-you-title">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="likes-you-title" className="flex items-center gap-1.5 text-sm font-semibold">
          <Heart className="h-3.5 w-3.5 fill-primary text-primary" aria-hidden />
          People who like you
        </h2>
        <span className="text-xs text-muted-foreground">
          {count} {count === 1 ? "person likes" : "people like"} you
        </span>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">Like them back and it's a match.</p>
      <ul className="no-scrollbar -mx-4 mt-3 flex gap-2.5 overflow-x-auto px-4 pb-1">
        {profiles.map((profile, i) => (
          <li
            key={profile.id}
            className="animate-float-up shrink-0"
            style={{ animationDelay: `${60 + Math.min(i, 8) * 40}ms` }}
          >
            <button
              type="button"
              onClick={() => onOpen(profile)}
              aria-label={`${profile.name}, ${profile.age}, likes you. View profile`}
              className="group relative block h-[7.25rem] w-[5.5rem] overflow-hidden rounded-[1.1rem] card-shadow ring-1 ring-black/5 tap"
            >
              <Photo src={profile.photos[0]} alt="" frameClassName="h-full w-full" />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-2 pb-1.5 pt-6 text-left text-white">
                <span className="block truncate text-[0.78rem] font-semibold leading-tight">
                  {profile.name}, {profile.age}
                </span>
              </span>
              <span className="absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                <Heart className="h-2.5 w-2.5 fill-current" aria-hidden />
              </span>
              {profile.verified && (
                <span className="absolute right-1.5 top-1.5 rounded-full bg-white p-px shadow-sm">
                  <Verified size={12} decorative />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
