import { Compass, Feather, Heart, Images, User } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { label: "Campus", icon: Images },
  { label: "Discover", icon: Compass },
  { label: "Matches", icon: Heart },
  { label: "Confessions", icon: Feather },
  { label: "Profile", icon: User },
] as const;

/** The app's floating tab bar, as drawn on the showcase screens. */
export function MiniTabBar({ active }: { active: (typeof TABS)[number]["label"] }) {
  return (
    <div className="absolute inset-x-3 bottom-3 flex rounded-[1.4rem] border border-border bg-card px-1.5 card-shadow">
      {TABS.map(({ label, icon: Icon }) => (
        <span key={label} className="flex min-h-14 flex-1 flex-col items-center justify-center gap-1 py-2">
          <span
            className={cn(
              "flex h-9 w-12 items-center justify-center rounded-full",
              label === active && "bg-primary/12",
            )}
          >
            <Icon
              className={cn("h-[1.35rem] w-[1.35rem]", label === active ? "text-primary-ink" : "text-muted-foreground")}
            />
          </span>
          <span
            className={cn(
              "text-[0.66rem] font-medium",
              label === active ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {label}
          </span>
        </span>
      ))}
    </div>
  );
}
