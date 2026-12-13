import { SafeImage } from "@/components/ui/SafeImage";
import { cn } from "@/lib/utils";
import type { CampusPerson } from "@/services";

/** A student's face, or their initial while the photo is unavailable. */
export function Avatar({ person, className }: { person: CampusPerson; className?: string }) {
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/12 font-title text-primary-ink",
        className,
      )}
    >
      {person.photoUrl ? (
        <SafeImage src={person.photoUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <span aria-hidden>{person.name.slice(0, 1).toUpperCase()}</span>
      )}
    </span>
  );
}
