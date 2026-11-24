import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { MobileFrame } from "./MobileFrame";
import { StatusBarScrim } from "./StatusBarScrim";

describe("the app's frame", () => {
  it("keeps a strip of board behind the status bar on every screen, not only the tabs and the Duo", () => {
    // Settings, Edit profile, the onboarding steps: any screen inside the frame.
    const { container } = render(
      <MemoryRouter>
        <MobileFrame>
          <main>Settings</main>
        </MobileFrame>
      </MemoryRouter>,
    );
    const scrim = container.querySelector("[data-status-bar-scrim]");
    // jsdom lays nothing out: the strip's height and place are what the classes say (env() is 0 in a browser).
    expect(scrim).toHaveClass("fixed", "top-0", "h-[env(safe-area-inset-top)]", "bg-background", "pointer-events-none");
    expect(scrim).toHaveAttribute("aria-hidden", "true");
    // Above the page and the bottom nav (z-30), below the story and photo viewers (z-35).
    expect(scrim).toHaveClass("z-34");
  });

  it("lets a screen lay its own colour over it (the Duo's warmer board)", () => {
    const { container } = render(<StatusBarScrim className="duo-atmosphere" />);
    expect(container.firstElementChild).toHaveClass("duo-atmosphere");
    expect(container.firstElementChild).not.toHaveClass("bg-background");
  });
});
