import {
  ArrowLeft,
  Bell,
  BookOpen,
  CreditCard,
  FileText,
  Receipt,
  Compass,
  HelpCircle,
  Info,
  Lock,
  Loader2,
  LogOut,
  Mail,
  Shield,
  ShieldOff,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { DeleteAccountSheet } from "@/components/settings/DeleteAccountSheet";
import { IdCheckRow } from "@/components/settings/IdCheckRow";
import { Row } from "@/components/settings/Row";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { SafeImage } from "@/components/ui/SafeImage";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { applyThemePreference, readThemePreference, saveThemePreference, type ThemePreference } from "@/lib/theme";
import { discoveryService, type BlockedProfile } from "@/services";
import { describeError } from "@/services/api";
import { useApp } from "@/state/useApp";
import type { NotificationSettings, ProfileId } from "@/types";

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
        "relative h-7 w-12 rounded-full transition-colors duration-200",
        on ? "bg-primary" : "bg-input",
      )}
    >
      <span
        className={cn(
          "absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-paper shadow-sm transition-transform duration-200",
          on ? "translate-x-5" : "translate-x-0",
        )}
      />
    </button>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="mt-5">
      <h2 className="font-shout mb-1.5 text-[1.3rem] uppercase leading-none text-marigold">
        {title}
      </h2>
      <div className="border-b border-border">{children}</div>
      {note && <p className="mt-2 px-1 text-xs leading-relaxed text-muted-foreground">{note}</p>}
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
  { key: "suggestions", label: "New people on your campus" },
];

/** Everyone the student has blocked (from the server), each with a way back. */
function useBlockedList() {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [items, setItems] = useState<BlockedProfile[]>([]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    discoveryService.blocked().then(
      (list) => {
        if (cancelled) return;
        setItems(list);
        setStatus("ready");
      },
      () => {
        if (!cancelled) setStatus("error");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);
  return {
    status,
    items,
    retry: () => setAttempt((n) => n + 1),
    remove: (id: ProfileId) => setItems((current) => current.filter((item) => item.id !== id)),
  };
}

type BlockedList = ReturnType<typeof useBlockedList>;

function BlockedSheet({
  open,
  onClose,
  list,
}: {
  open: boolean;
  onClose: () => void;
  list: BlockedList;
}) {
  const { unblockProfile } = useApp();
  const { toast } = useToast();
  const blocked = list.items;

  return (
    <BottomSheet open={open} onClose={onClose} title="Blocked profiles">
      {list.status === "loading" ? (
        <p className="py-6 text-center text-sm text-muted-foreground" role="status">
          Loading…
        </p>
      ) : list.status === "error" ? (
        <p className="py-6 text-center text-sm text-muted-foreground" role="alert">
          Couldn't load your blocked list.{" "}
          <button
            type="button"
            onClick={list.retry}
            className="font-semibold text-foreground underline underline-offset-2"
          >
            Try again
          </button>
        </p>
      ) : blocked.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">You haven't blocked anyone.</p>
      ) : (
        <>
          <p className="text-sm leading-relaxed text-muted-foreground">
            They can't see you, and you won't see them. Unblocking lets them show up in Discover
            again, as someone new.
          </p>
          <ul className="mt-4 divide-y divide-border">
            {blocked.map((profile) => (
              <li key={profile.id} className="flex items-center gap-3 py-3">
                <SafeImage
                  src={profile.photo}
                  alt=""
                  className="h-11 w-11 shrink-0 rounded-full bg-muted object-cover"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{profile.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">@{profile.username}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    unblockProfile(profile.id).then(
                      () => {
                        list.remove(profile.id);
                        toast({ title: `${profile.name} is unblocked` });
                      },
                      (error: unknown) =>
                        toast({ title: "Couldn't unblock right now", description: describeError(error) }),
                    );
                  }}
                  className="min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold ring-1 ring-border transition-colors hover:bg-muted"
                >
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </BottomSheet>
  );
}

type Confirm = "discovery" | "erase" | null;

export default function Settings() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const {
    settings,
    updateSettings,
    currentUser,
    accountEmail,
    logOut,
    clearThisDevice,
    clearDeviceDuos,
    deleteAccount,
  } = useApp();
  const blockedList = useBlockedList();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [blockedOpen, setBlockedOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>(readThemePreference);

  useEffect(() => applyThemePreference(theme), [theme]);

  const chooseTheme = (next: ThemePreference) => {
    saveThemePreference(next);
    setTheme(next);
  };

  /** Logging out (or erasing) ends the session on the server first; offline, nothing changes. */
  const leave = async (action: () => Promise<void>) => {
    if (leaving) return;
    setLeaving(true);
    try {
      await action();
    } catch (error) {
      setLeaving(false);
      toast({ title: "Couldn't log out", description: describeError(error) });
    }
  };

  const setNotification = (key: keyof NotificationSettings, value: boolean) =>
    updateSettings({
      notifications: { ...settings.notifications, [key]: value },
    });

  return (
    <div className="min-h-app bg-background">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-background/97 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <button
          type="button"
          onClick={() => navigate(ROUTES.profile)}
          aria-label="Back to profile"
          className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-card"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-title text-lg">Settings</h1>
      </div>

      <div className="mx-auto max-w-md px-4 py-4">
        <div className="flex items-center gap-3 rounded-2xl bg-card p-4 ring-1 ring-border">
          <SafeImage
            src={currentUser?.thumbnails[0]}
            alt=""
            className="h-12 w-12 rounded-full bg-muted object-cover"
          />
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">
              {currentUser?.name}, {currentUser?.age}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {currentUser?.college}
              {currentUser?.username ? ` · @${currentUser.username}` : ""}
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate(ROUTES.editProfile)}
            className="min-h-9 rounded-full bg-foreground px-4 text-xs font-semibold text-background tap"
          >
            Edit
          </button>
        </div>

        <Card title="Account">
          <Row
            icon={Mail}
            label="Email"
            sub={accountEmail ? "Verified · you log in with it" : "Not linked to this profile"}
            right={
              accountEmail ? (
                <span className="min-w-0 max-w-[48%] truncate text-xs text-muted-foreground">
                  {accountEmail}
                </span>
              ) : undefined
            }
          />
          <IdCheckRow />
          <Row
            icon={CreditCard}
            label="Payments"
            sub="What you've paid for, receipts and refunds"
            onClick={() => navigate(ROUTES.payments)}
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
            icon={ShieldOff}
            label="Blocked profiles"
            sub={
              blockedList.status !== "ready"
                ? undefined
                : blockedList.items.length === 0
                  ? "Nobody"
                  : `${blockedList.items.length} blocked`
            }
            onClick={() => setBlockedOpen(true)}
          />
        </Card>

        <Card title="Appearance">
          <div className="grid grid-cols-2 gap-2 py-3" aria-label="Theme">
            {([
              ["plum", "Plum"],
              ["dark", "Dark"],
              ["light", "Light"],
              ["system", "Match device"],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={theme === value}
                onClick={() => chooseTheme(value)}
                className={cn(
                  "min-h-11 rounded-xl px-3 text-sm font-semibold ring-1 ring-border tap",
                  theme === value ? "bg-primary text-ink" : "bg-card text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="pb-3 text-xs text-muted-foreground">Match device follows your phone’s appearance setting.</p>
        </Card>

        <Card title="Help & about">
          <Row icon={HelpCircle} label="Help & FAQs" sub="How Campus Crush works" onClick={() => navigate(ROUTES.help)} />
          <Row
            icon={BookOpen}
            label="Community guidelines"
            sub="How we treat each other"
            onClick={() => navigate(ROUTES.guidelines)}
          />
          <Row icon={Lock} label="Privacy" sub="What happens to your information" onClick={() => navigate(ROUTES.privacy)} />
          <Row icon={FileText} label="Terms of use" sub="The agreement for using Campus Crush" onClick={() => navigate(ROUTES.terms)} />
          <Row icon={Receipt} label="Cancellation and refunds" sub="How payments for plans work" onClick={() => navigate(ROUTES.refunds)} />
          <Row
            icon={ShieldCheck}
            label="Child safety"
            sub="Our standards, and how to report"
            onClick={() => navigate(ROUTES.childSafety)}
          />
          <Row icon={Mail} label="Contact us" sub="Questions, complaints and the Grievance Officer" onClick={() => navigate(ROUTES.contact)} />
          <Row
            icon={Info}
            label="About Campus Crush"
            sub="Who makes it"
            onClick={() => navigate(ROUTES.about)}
          />
        </Card>

        <button
          type="button"
          onClick={() => void leave(logOut)}
          disabled={leaving}
          aria-busy={leaving}
          className="mt-6 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-card text-sm font-semibold text-foreground ring-1 ring-border transition-colors hover:bg-muted disabled:opacity-70 tap"
        >
          {leaving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <LogOut className="h-4 w-4" aria-hidden />
          )}{" "}
          Log out
        </button>
        <p className="mt-2 text-center text-xs leading-relaxed text-muted-foreground">
          Your profile, matches and Duos stay with your account. Log back in with the same email.
        </p>
        <button
          type="button"
          onClick={() => setDeleting(true)}
          className="mx-auto mt-4 block min-h-11 px-3 text-xs font-semibold text-destructive underline underline-offset-2 tap"
        >
          Delete account
        </button>
        <DeleteAccountSheet
          open={deleting}
          onClose={() => setDeleting(false)}
          onDelete={deleteAccount}
        />

        <p className="mt-8 text-center text-[0.77rem] text-muted-foreground">
          Campus Crush · Made with care ✦
        </p>

        {/* This device's own data: kept deliberately quiet, and each asks first. */}
        <div className="mt-3 text-center text-[0.77rem] text-muted-foreground">
          {confirm === null ? (
            <p className="flex flex-wrap items-center justify-center gap-x-3">
              <span>This device:</span>
              <button
                type="button"
                onClick={() => setConfirm("discovery")}
                className="min-h-11 underline underline-offset-2 transition hover:text-foreground"
              >
                clear Duos on this device
              </button>
              <button
                type="button"
                onClick={() => setConfirm("erase")}
                className="min-h-11 underline underline-offset-2 transition hover:text-foreground"
              >
                log out and clear this device
              </button>
            </p>
          ) : (
            <p>
              {confirm === "discovery"
                ? "Clear the Duos kept on this device? Your likes, matches, profile and plan stay."
                : "Log out and clear everything this app saved on this device? Your account stays."}{" "}
              <button
                type="button"
                onClick={() => {
                  if (confirm === "discovery") {
                    clearDeviceDuos();
                    toast({ title: "Duos cleared on this device", description: "Your likes and matches are kept." });
                  } else {
                    void leave(clearThisDevice);
                  }
                  setConfirm(null);
                }}
                className="min-h-11 font-semibold text-destructive underline underline-offset-2"
              >
                {confirm === "discovery" ? "Clear" : "Log out and clear"}
              </button>{" "}
              ·{" "}
              <button
                type="button"
                onClick={() => setConfirm(null)}
                className="min-h-11 font-semibold text-foreground underline underline-offset-2"
              >
                Cancel
              </button>
            </p>
          )}
        </div>
        <div className="h-6" />
      </div>

      <BlockedSheet open={blockedOpen} onClose={() => setBlockedOpen(false)} list={blockedList} />
    </div>
  );
}
