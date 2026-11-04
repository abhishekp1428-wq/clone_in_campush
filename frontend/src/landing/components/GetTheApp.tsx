import { Download, Share } from "lucide-react";
import { useEffect, useState } from "react";
import { isNativeApp } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { APK_PATH, apkIsPublished } from "@/services/appDownload";

type Phone = "android" | "iphone" | "other";

function whichPhone(): Phone {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  // iPadOS reports itself as a Mac; the touch screen gives it away.
  const iPad = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return /iPhone|iPad|iPod/.test(ua) || iPad ? "iphone" : "other";
}

function alreadyInstalled(): boolean {
  const homeScreen = (navigator as { standalone?: boolean }).standalone === true;
  return isNativeApp() || homeScreen || window.matchMedia("(display-mode: standalone)").matches;
}

interface GetTheAppProps {
  /** Shown when there's nothing to install here: a computer, or already installed. */
  fallback?: string;
  onDark?: boolean;
  /** Centre it, for a centred section. */
  center?: boolean;
  className?: string;
}

/**
 * How to keep Campus Crush on this phone, for whichever phone it is.
 *
 * Android gets the APK — but only once one has really been published: the link
 * appears after the file answers as an APK, so a deployment without one never
 * offers a download that leads nowhere. iPhones can't install apps from a
 * website, so they get Safari's Add to Home Screen, which opens the site full
 * screen like an app (index.html carries the tags it reads).
 */
export function GetTheApp({ fallback, onDark = false, center = false, className }: GetTheAppProps) {
  const [phone] = useState(whichPhone);
  const [installed] = useState(alreadyInstalled);
  const [apkReady, setApkReady] = useState(false);

  useEffect(() => {
    if (installed || phone !== "android") return;
    const controller = new AbortController();
    void apkIsPublished(controller.signal).then((published) => {
      if (!controller.signal.aborted) setApkReady(published);
    });
    return () => controller.abort();
  }, [installed, phone]);

  const muted = onDark ? "text-white/60" : "text-muted-foreground";
  const align = center ? "text-center" : undefined;

  if (!installed && phone === "android" && apkReady) {
    return (
      <div className={cn("flex flex-col", center ? "items-center text-center" : "items-start", className)}>
        <a
          href={APK_PATH}
          download
          className={cn(
            "inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline-offset-4 hover:underline",
            onDark ? "text-white" : "text-foreground",
          )}
        >
          <Download className="h-4 w-4" aria-hidden />
          Get the Android app
          <span className={cn("font-normal", muted)}>· Android 7 or newer</span>
        </a>
        {/* What Chrome does with any app from outside the Play Store. Said up
            front, so the warnings read as expected steps rather than a red flag. */}
        <p className={cn("max-w-sm text-xs leading-relaxed", muted)}>
          Chrome asks you to confirm the download, then to allow installs from Chrome. Both are normal
          for an app from outside the Play Store.
        </p>
      </div>
    );
  }
  if (!installed && phone === "iphone") {
    return (
      <p className={cn("text-sm", muted, align, className)}>
        On iPhone, tap <Share className="inline h-4 w-4 align-[-2px]" aria-label="Share" /> in Safari,
        then <span className="font-semibold">Add to Home Screen</span>.
      </p>
    );
  }
  return fallback ? <p className={cn("text-sm", muted, align, className)}>{fallback}</p> : null;
}
