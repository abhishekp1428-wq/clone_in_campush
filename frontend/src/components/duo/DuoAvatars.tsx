import { Photo } from "@/components/ui/Photo";
import { cn } from "@/lib/utils";

interface DuoAvatarsProps {
  partnerPhoto: string | undefined;
  partnerName: string;
  viewerPhoto: string | undefined;
  /** Diameter in px. */
  size: number;
  /** How much the second avatar overlaps the first (px). */
  overlap: number;
  className?: string;
  /** Ring colour matching the surface behind (so the overlap reads cleanly). */
  ringClassName?: string;
}

/** Two overlapping portraits: the partner first, then the viewer. */
export function DuoAvatars({
  partnerPhoto,
  partnerName,
  viewerPhoto,
  size,
  overlap,
  className,
  ringClassName = "ring-background",
}: DuoAvatarsProps) {
  const style = { width: size, height: size };
  return (
    <span className={cn("flex shrink-0 items-center", className)}>
      <span className={cn("relative z-10 rounded-full ring-2", ringClassName)} style={style}>
        <Photo src={partnerPhoto} alt={partnerName} frameClassName="h-full w-full rounded-full" />
      </span>
      <span
        className={cn("relative rounded-full ring-2", ringClassName)}
        style={{ ...style, marginLeft: -overlap }}
      >
        <Photo src={viewerPhoto} alt="You" frameClassName="h-full w-full rounded-full" />
      </span>
    </span>
  );
}
