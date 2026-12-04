import { Check, Download, FolderOpen, MoreVertical, Share, ShieldCheck, SquarePlus, X, type LucideIcon } from "lucide-react";
import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { canPromptInstall, onInstallPromptChange, promptInstall } from "@/lib/installPrompt";
import { inWebView, whichDevice } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { APK_PATH, apkIsPublished, IOS_DISTRIBUTION_URL } from "@/services/appDownload";
import { ctaClasses, type CtaSize, type CtaTone } from "./cta";
import { OpenSheet } from "./getAppContext";

/** The one way into Campus Crush from the website. Accounts live inside the app. */
export function GetAppButton({
  children = "Get the app",
  tone,
  size,
  className,
}: {
  children?: ReactNode;
  tone?: CtaTone;
  size?: CtaSize;
  className?: string;
}) {
  const open = useContext(OpenSheet);
  return (
    <button type="button" onClick={open} className={ctaClasses(tone, size, className)}>
      <Download className="h-[1.1em] w-[1.1em]" aria-hidden />
      {children}
    </button>
  );
}

function Step({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3.5 border-t border-ink/15 py-3 text-[1.1rem] font-medium leading-snug">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-paper">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span>{children}</span>
    </li>
  );
}

const primary =
  "flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-[1.1rem] font-semibold text-paper outline-hidden transition-transform active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-paper";
const secondary =
  "flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-[1.05rem] font-semibold ring-1 ring-ink/40 outline-hidden transition-transform active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ink";

/** Android: the signed app first, the web app second. */
function AndroidSteps() {
  const [apk, setApk] = useState<boolean | null>(null);
  const [installed, setInstalled] = useState(false);
  const oneTap = useSyncExternalStore(onInstallPromptChange, canPromptInstall);

  useEffect(() => {
    const controller = new AbortController();
    void apkIsPublished(controller.signal).then((published) => {
      if (!controller.signal.aborted) setApk(published);
    });
    return () => controller.abort();
  }, []);

  const install = async () => setInstalled(await promptInstall());

  if (installed) {
    return (
      <p role="status" className="mt-5 flex items-center gap-2 text-[1.15rem] font-semibold">
        <Check className="h-5 w-5 shrink-0" aria-hidden />
        Installed. Open Campus Crush from your home screen.
      </p>
    );
  }
  return (
    <div className="mt-5">
      {apk && (
        <>
          <a href={APK_PATH} download className={primary}>
            <Download className="h-5 w-5" aria-hidden />
            Download for Android
          </a>
          {/* What Android does with any app from outside the Play Store. Said up
              front, so the warnings read as expected steps rather than a red flag. */}
          <p className="mt-2 text-center text-[0.95rem] font-medium text-ink/80">Android 7 or newer</p>
          <ol className="mt-3 border-b border-ink/15">
            <Step icon={FolderOpen}>Open the file once it has downloaded</Step>
            <Step icon={ShieldCheck}>If Android asks, allow installs from Chrome</Step>
            <Step icon={Check}>Tap Install, then open Campus Crush</Step>
          </ol>
          <p className="mt-2.5 text-[0.95rem] leading-snug text-ink/80">
            Those prompts are normal for an app from outside the Play Store. Only install it from
            this site, never from a file someone forwards you. The only permission it asks for is
            your camera.
          </p>
        </>
      )}
      {oneTap ? (
        <button type="button" onClick={() => void install()} className={cn(apk ? secondary : primary, apk && "mt-4")}>
          Install the web app
        </button>
      ) : apk ? (
        <p className="mt-3 text-[0.95rem] leading-snug text-ink/80">
          Or install the web app: in Chrome, tap the menu, then Add to Home screen.
        </p>
      ) : (
        apk === false && (
          <>
            <p className="text-[1.05rem] font-semibold">Install the web app</p>
            <ol className="mt-2 border-b border-ink/15">
              <Step icon={MoreVertical}>In Chrome, tap the menu</Step>
              <Step icon={SquarePlus}>Tap Add to Home screen</Step>
            </ol>
          </>
        )
      )}
    </div>
  );
}

function IosSteps() {
  return (
    <div className="mt-5">
      {IOS_DISTRIBUTION_URL ? (
        <a href={IOS_DISTRIBUTION_URL} className={primary}>
          <Download className="h-5 w-5" aria-hidden />
          Download for iOS
        </a>
      ) : (
        <button type="button" disabled className={cn(primary, "cursor-not-allowed opacity-60")}>
          <Download className="h-5 w-5" aria-hidden />
          iOS App — Coming Soon
        </button>
      )}
      {!IOS_DISTRIBUTION_URL && (
        <p className="mt-3 text-[1rem] leading-snug text-ink/85">
          The iOS app is being prepared. You can use Campus Crush on Safari and add it to your iPhone or iPad Home Screen.
        </p>
      )}
      <a href={window.location.origin} className={cn(secondary, "mt-3")}>
        Use Campus Crush on Safari
      </a>
      <p className="mt-3 text-[0.95rem] leading-snug text-ink/80">
        {IOS_DISTRIBUTION_URL ? "To add the website to your Home Screen, open it in Safari:" : "In Safari, open campuscrush.cc, then:"}
      </p>
      <ol className="mt-3 border-b border-ink/15">
        <Step icon={Share}>Tap Share</Step>
        <Step icon={SquarePlus}>Tap Add to Home Screen</Step>
        <Step icon={Check}>Open Campus Crush from your home screen</Step>
      </ol>
    </div>
  );
}

/** A computer can't install it, so it hands the visitor to their phone. */
function ComputerSteps() {
  const address = window.location.origin;
  const [dots, setDots] = useState<{ size: number; path: string } | null>(null);

  useEffect(() => {
    let live = true;
    // Only a computer ever needs this, so nobody on a phone downloads it.
    void import("qrcode-generator").then(({ default: qrcode }) => {
      if (!live) return;
      const code = qrcode(0, "M");
      // Straight to this sheet on the phone, rather than the top of the page.
      code.addData(`${address}/#get`);
      code.make();
      const size = code.getModuleCount();
      let path = "";
      for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
          if (code.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
        }
      }
      setDots({ size, path });
    });
    return () => {
      live = false;
    };
  }, [address]);

  return (
    <div className="mt-5 flex items-center gap-5">
      <div className="h-36 w-36 shrink-0 rounded-xl bg-white p-2">
        {dots && (
          <svg
            viewBox={`0 0 ${dots.size} ${dots.size}`}
            className="h-full w-full"
            shapeRendering="crispEdges"
            role="img"
            aria-label={`QR code for ${address}`}
          >
            <path d={dots.path} fill="#21071c" />
          </svg>
        )}
      </div>
      <p className="text-[1.1rem] font-medium leading-snug">
        Scan this with your phone's camera, or open{" "}
        <span className="font-semibold break-all">{address.replace(/^https?:\/\//, "")}</span> there.
      </p>
    </div>
  );
}

function ForeignBrowser() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(window.location.origin);
    setCopied(true);
  };
  return (
    <div className="mt-5">
      <p className="text-[1.1rem] font-medium leading-snug">
        This is another app's browser, and it can't install anything. Open this page in Chrome or Safari.
      </p>
      <button type="button" onClick={() => void copy()} className={cn(primary, "mt-4")}>
        {copied ? "Link copied" : "Copy the link"}
      </button>
    </div>
  );
}

function SheetBody({ onClose }: { onClose: () => void }) {
  const [device] = useState(whichDevice);
  const [foreign] = useState(inWebView);
  return (
    <div className="relative px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 sm:px-7 sm:pb-7">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-ink"
      >
        <X className="h-5 w-5" aria-hidden />
      </button>
      <h2 id="get-app-title" className="pr-10 font-display text-[2.2rem] leading-[1.05]">
        {device === "computer" ? "It lives on your phone." : device === "iphone" ? "Campus Crush for iOS" : "Get Campus Crush"}
      </h2>
      {device === "iphone" ? (
        <p className="mt-2 text-[1.075rem] font-medium leading-snug text-ink/85">
          {IOS_DISTRIBUTION_URL
            ? "Get the Campus Crush app for your iPhone or iPad."
            : "A little more time, then Campus Crush will be ready for iPhone and iPad."}
        </p>
      ) : (
        <p className="mt-2 text-[1.075rem] font-medium leading-snug text-ink/85">
          Campus Crush doesn't run in a browser. Install it, then join with your campus email inside
          the app.
        </p>
      )}
      {foreign ? (
        <ForeignBrowser />
      ) : device === "android" ? (
        <AndroidSteps />
      ) : device === "iphone" ? (
        <IosSteps />
      ) : (
        <ComputerSteps />
      )}
    </div>
  );
}

/**
 * The install sheet, available to every button on the page. A native <dialog>:
 * the browser handles the focus trap, Esc and the backdrop. Its contents mount
 * on first open, so visitors who never tap don't pay for the APK check.
 */
export function GetAppProvider({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);

  const open = useCallback(() => {
    setOpened(true);
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const close = useCallback(() => dialog.current?.close(), []);

  return (
    <OpenSheet.Provider value={open}>
      {children}
      <dialog
        ref={dialog}
        aria-labelledby="get-app-title"
        onClick={(event) => {
          // A tap on the backdrop lands on the dialog itself, not on its contents.
          if (event.target === dialog.current) close();
        }}
        className="get-app-sheet"
      >
        {opened && <SheetBody onClose={close} />}
      </dialog>
    </OpenSheet.Provider>
  );
}

