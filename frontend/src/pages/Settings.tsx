import {
  ArrowLeft,
  Bell,
  ChevronRight,
  Compass,
  HelpCircle,
  Info,
  Lock,
  LogOut,
  Palette,
  Shield,
  User,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { SafeImage } from "@/components/ui/SafeImage";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/useApp";
import type { NotificationSettings } from "@/types";

interface ToggleProps {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
}

function Toggle({ on, onChange, label }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn(
        "relative h-6 w-11 rounded-full transition-colors",
        on ? "bg-primary" : "bg-muted",
      )}
    >
      <span
        className={cn(
          "absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200",
          on ? "translate-x-5" : "translate-x-0",
        )}
      />
    </button>
  );
}

const ROW_CLASS =
  "flex w-full items-center gap-3 border-b border-border px-4 py-3.5 text-left last:border-0 hover:bg-muted/50";

interface RowProps {
  icon: LucideIcon;
  label: string;
  sub?: string;
  /** Trailing control or value; defaults to a chevron. */
  right?: ReactNode;
  onClick?: () => void;
}

/** A settings row: a button when it navigates, a plain row when it holds a control. */
function Row({ icon: Icon, label, sub, right, onClick }: RowProps) {
  const content = (
    <>
      <Icon className="h-4 w-4 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        {sub && <span className="block text-xs text-muted-foreground">{sub}</span>}
      </span>
      {right ?? <ChevronRight className="h-4 w-4 text-muted-foreground" />}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className={ROW_CLASS}>
      {content}
    </button>
  ) : (
    <div className={ROW_CLASS}>{content}</div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-5">
      <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h2>
      <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border">
        {children}
      </div>
    </div>
  );
}

const NOTIFICATION_ROWS: readonly {
  key: keyof NotificationSettings;
  label: string;
}[] = [
  { key: "matches", label: "New matches" },
  { key: "messages", label: "Messages in your Duos" },
  { key: "likes", label: "Likes" },
  { key: "suggestions", label: "Suggestions" },
];

export default function Settings() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { settings, updateSettings, currentUser, resetDemo, resetDiscoveryDemo, blockedIds } =
    useApp();
  const [confirmReset, setConfirmReset] = useState(false);

  const setNotification = (key: keyof NotificationSettings, value: boolean) =>
    updateSettings({
      notifications: { ...settings.notifications, [key]: value },
    });

  return (
    <div className="min-h-app bg-background">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-background/[0.97] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <button
          type="button"
          onClick={() => navigate(ROUTES.profile)}
          aria-label="Back to profile"
          className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-card"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-display text-lg">Settings</h1>
      </div>

      <div className="mx-auto max-w-md px-4 py-4">
        <div className="flex items-center gap-3 rounded-2xl bg-card p-4 ring-1 ring-border">
          <SafeImage
            src={currentUser?.photos[0]}
            alt={currentUser?.name}
            className="h-12 w-12 rounded-full object-cover"
          />
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">
              {currentUser?.name}, {currentUser?.age}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {currentUser?.college} · {currentUser?.email ?? "Demo account"}
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate(ROUTES.editProfile)}
            className="rounded-full bg-foreground px-3 py-1.5 text-xs font-semibold text-background tap"
          >
            Edit
          </button>
        </div>

        <Card title="Account">
          <Row
            icon={User}
            label="Email"
            sub="Demo — not changeable"
            right={
              <span className="text-xs text-muted-foreground">
                demo@campuscrush.app
              </span>
            }
          />
          <Row
            icon={Info}
            label="Phone number"
            sub="Not connected"
            right={<span className="text-xs text-primary">Add</span>}
          />
        </Card>

        <Card title="Discovery">
          <Row
            icon={Compass}
            label="Discovery preferences"
            sub="Who you see, year, program, interests"
            onClick={() => navigate(ROUTES.preferences)}
          />
          <Row
            icon={Shield}
            label="Incognito mode"
            right={
              <Toggle
                label="Incognito mode"
                on={settings.incognito}
                onChange={(on) => {
                  updateSettings({ incognito: on });
                  toast({ title: on ? "Incognito on" : "Incognito off" });
                }}
              />
            }
          />
        </Card>

        <Card title="Notifications">
          {NOTIFICATION_ROWS.map(({ key, label }) => (
            <Row
              key={key}
              icon={Bell}
              label={label}
              right={
                <Toggle
                  label={`${label} notifications`}
                  on={settings.notifications[key]}
                  onChange={(on) => setNotification(key, on)}
                />
              }
            />
          ))}
        </Card>

        <Card title="Privacy & safety">
          <Row
            icon={Lock}
            label="Read receipts"
            right={
              <Toggle
                label="Read receipts"
                on={settings.readReceipts}
                onChange={(on) => updateSettings({ readReceipts: on })}
              />
            }
          />
          <Row
            icon={Shield}
            label="Blocked profiles"
            sub={`${blockedIds.length} blocked`}
            right={<span />}
          />
          <Row icon={Shield} label="Report a problem" />
        </Card>

        <Card title="Appearance">
          <Row
            icon={Palette}
            label="Theme"
            sub={settings.appearance === "light" ? "Light" : "Dark"}
            right={
              <Toggle
                label="Dark theme"
                on={settings.appearance === "dark"}
                onChange={(on) => updateSettings({ appearance: on ? "dark" : "light" })}
              />
            }
          />
        </Card>

        <Card title="Support">
          <Row icon={HelpCircle} label="Help center" sub="FAQs & contact" />
          <Row
            icon={Info}
            label="About Campus Crush"
            sub="Version 1.0 · Prototype"
            right={<span className="text-xs text-muted-foreground">v1.0</span>}
          />
        </Card>

        <button
          type="button"
          onClick={() => {
            resetDemo();
            toast({ title: "Demo reset", description: "Starting fresh." });
          }}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card py-3.5 text-sm font-semibold text-rose-500 tap"
        >
          <LogOut className="h-4 w-4" /> Reset demo & sign out
        </button>

        <p className="mt-6 text-center text-[0.7rem] text-muted-foreground/70">
          Campus Crush · A design prototype · Made with care ✦
        </p>

        {/* Developer reset: kept deliberately quiet. */}
        <div className="mt-3 text-center">
          {confirmReset ? (
            <p className="text-[0.7rem] text-muted-foreground">
              Clear likes, passes, matches, Duos and filters?{" "}
              <button
                type="button"
                onClick={() => {
                  resetDiscoveryDemo();
                  setConfirmReset(false);
                  toast({ title: "Discovery demo reset", description: "Your profile and plan are kept." });
                }}
                className="min-h-8 font-semibold text-rose-600 underline underline-offset-2"
              >
                Reset
              </button>{" "}
              ·{" "}
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-8 font-semibold underline underline-offset-2"
              >
                Cancel
              </button>
            </p>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="min-h-8 text-[0.7rem] text-muted-foreground/70 underline underline-offset-2 transition hover:text-muted-foreground"
            >
              Developer: reset discovery demo
            </button>
          )}
        </div>
        <div className="h-6" />
      </div>
    </div>
  );
}
