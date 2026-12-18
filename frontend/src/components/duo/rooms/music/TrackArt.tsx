import { cn } from "@/lib/utils";
import type { TrackArt as Art } from "@/types";
import { trackArt } from "@/lib/media";
import type { MusicTrack } from "@/types";

/** Cover art, drawn from the track's two colours and a motif. No image files. */
export function TrackArt({
  art,
  className,
  rounded = "rounded-[1.6rem]",
  title,
}: {
  art: Art;
  className?: string;
  rounded?: string;
  title?: string;
}) {
  const id = `art-${art.motif}-${art.from.slice(1)}-${art.to.slice(1)}`;
  return (
    <svg
      viewBox="0 0 100 100"
      className={cn("block h-full w-full", rounded, className)}
      role={title ? "img" : "presentation"}
      aria-label={title ? `Cover art for ${title}` : undefined}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={art.from} />
          <stop offset="1" stopColor={art.to} />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#${id})`} />
      <g fill="none" stroke={art.accent} strokeOpacity="0.75" strokeWidth="1.4">
        {art.motif === "sun" && (
          <>
            <circle cx="50" cy="54" r="18" fill={art.accent} fillOpacity="0.85" stroke="none" />
            {[26, 34, 42].map((r) => (
              <circle key={r} cx="50" cy="54" r={r} strokeOpacity={0.5 - r / 140} />
            ))}
          </>
        )}
        {art.motif === "waves" &&
          [30, 45, 60, 75].map((y, i) => (
            <path key={y} d={`M-5 ${y} Q 20 ${y - 10 + i * 2} 45 ${y} T 105 ${y}`} strokeOpacity={0.65 - i * 0.1} />
          ))}
        {art.motif === "grid" && (
          <>
            {[20, 40, 60, 80].map((x) => (
              <line key={`v${x}`} x1={x} y1="0" x2={x} y2="100" strokeOpacity="0.35" />
            ))}
            {[20, 40, 60, 80].map((y) => (
              <line key={`h${y}`} x1="0" y1={y} x2="100" y2={y} strokeOpacity="0.35" />
            ))}
            <circle cx="62" cy="38" r="12" fill={art.accent} fillOpacity="0.9" stroke="none" />
          </>
        )}
        {art.motif === "moon" && (
          <>
            <circle cx="58" cy="42" r="20" fill={art.accent} fillOpacity="0.92" stroke="none" />
            <circle cx="48" cy="38" r="20" fill={art.from} stroke="none" />
            {[[22, 72], [70, 76], [36, 20], [82, 26]].map(([x, y]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill={art.accent} stroke="none" />
            ))}
          </>
        )}
        {art.motif === "rings" &&
          [10, 20, 30, 40].map((r, i) => (
            <circle key={r} cx="50" cy="50" r={r} strokeOpacity={0.7 - i * 0.12} strokeWidth={1.8 - i * 0.2} />
          ))}
        {art.motif === "petals" &&
          [0, 72, 144, 216, 288].map((angle) => (
            <ellipse
              key={angle}
              cx="50"
              cy="34"
              rx="10"
              ry="20"
              fill={art.accent}
              fillOpacity="0.55"
              stroke="none"
              transform={`rotate(${angle} 50 50)`}
            />
          ))}
        {art.motif === "stripes" &&
          [-20, 0, 20, 40, 60, 80].map((x, i) => (
            <line
              key={x}
              x1={x}
              y1="110"
              x2={x + 40}
              y2="-10"
              strokeWidth={i % 2 ? 5 : 2}
              strokeOpacity={0.3 + (i % 2) * 0.2}
            />
          ))}
      </g>
    </svg>
  );
}

export function TrackCover({ track, className, rounded, title }: { track: MusicTrack; className?: string; rounded?: string; title?: string }) {
  const art = trackArt(track);
  if (art) return <TrackArt art={art} className={className} rounded={rounded} title={title} />;
  if (track.kind === "itunes" && track.artworkUrl) return <img src={track.artworkUrl} className={cn("block h-full w-full object-cover", rounded, className)} alt={title ? `Cover art for ${title}` : ""} />;
  return <span className={cn("block h-full w-full bg-muted", rounded, className)} aria-hidden />;
}
