import { useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The app is designed at this size; screens render at it and scale to fit. */
const SCREEN_W = 375;
const SCREEN_H = 812;

interface PhoneFrameProps {
  children: ReactNode;
  /** What the screen shows, for screen readers (the screen itself is decorative). */
  label: string;
  className?: string;
}

/**
 * A phone with real Campus Crush UI inside. The screen is laid out at the
 * app's own 375×812 and scaled to the frame, so what's shown is pixel-for-pixel
 * the product. It's a picture: its controls can't be focused or clicked.
 */
export function PhoneFrame({ children, label, className }: PhoneFrameProps) {
  const screenRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const screen = screenRef.current;
    const content = contentRef.current;
    if (!screen || !content) return;
    // A picture of the app, not the app: keep its buttons out of the tab order.
    content.inert = true;
    // Scale to the screen's width. The observer reports sizes after the
    // browser's own layout and before it paints — reading the width here
    // instead would force a layout of the whole page mid-render. The scale is
    // set on the element directly, so resizing never re-renders the screen.
    const observer = new ResizeObserver(([entry]) => {
      if (entry) content.style.transform = `scale(${entry.contentRect.width / SCREEN_W})`;
    });
    observer.observe(screen);
    return () => observer.disconnect();
  }, []);

  return (
    <div role="img" aria-label={label} className={cn("relative select-none", className)}>
      <div className="relative rounded-[3.1rem] bg-[linear-gradient(145deg,#3a2a3f,#140e17_55%,#2a1f2e)] p-[0.6rem] shadow-[0_2px_0_1px_hsl(280_20%_30%/0.5)_inset,0_50px_90px_-30px_hsl(280_40%_15%/0.55),0_24px_40px_-24px_hsl(350_60%_40%/0.35)]">
        {/* Side buttons */}
        <span className="absolute -left-[3px] top-[22%] h-12 w-[3px] rounded-l bg-[#2a1f2e]" aria-hidden />
        <span className="absolute -left-[3px] top-[32%] h-12 w-[3px] rounded-l bg-[#2a1f2e]" aria-hidden />
        <span className="absolute -right-[3px] top-[27%] h-16 w-[3px] rounded-r bg-[#2a1f2e]" aria-hidden />
        <div
          ref={screenRef}
          // The app's own ink: the screen mustn't inherit a dark section's white text.
          className="relative aspect-[375/812] overflow-hidden rounded-[2.55rem] bg-background text-left text-foreground"
        >
          <div
            ref={contentRef}
            aria-hidden
            className="absolute left-0 top-0 origin-top-left"
            style={{ width: SCREEN_W, height: SCREEN_H }}
          >
            {children}
          </div>
          {/* The island and a soft glass sheen over the screen. */}
          <span className="pointer-events-none absolute left-1/2 top-[0.55rem] h-[1.55rem] w-[5.4rem] -translate-x-1/2 rounded-full bg-black" aria-hidden />
          <span
            className="pointer-events-none absolute inset-0 rounded-[2.55rem] bg-[linear-gradient(115deg,hsl(0_0%_100%/0.14),transparent_32%)]"
            aria-hidden
          />
        </div>
      </div>
    </div>
  );
}
