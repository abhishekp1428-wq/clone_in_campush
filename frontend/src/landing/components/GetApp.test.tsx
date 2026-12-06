import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GetAppButton, GetAppProvider } from "./GetApp";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";

describe("iOS Get App sheet", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    const dialogPrototype = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
    delete dialogPrototype.showModal;
    delete dialogPrototype.close;
    delete (window as { Capacitor?: unknown }).Capacitor;
  });

  it("shows the Coming Soon state and Safari Home Screen instructions when no Apple link is configured", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE);
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute("open");
      },
    });

    render(
      <GetAppProvider>
        <GetAppButton />
      </GetAppProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Get the app" }));

    expect(screen.getByRole("heading", { name: "Campus Crush for iOS" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "iOS App — Coming Soon" })).toBeDisabled();
    expect(screen.getByText(/iOS app is being prepared/i)).toBeInTheDocument();
    // Only the Home Screen runs the app: no link back to this same page.
    expect(screen.queryByRole("link", { name: /Safari/ })).not.toBeInTheDocument();
    expect(screen.getByText("Tap Share")).toBeInTheDocument();
    expect(screen.getByText("Tap Add to Home Screen")).toBeInTheDocument();
    expect(screen.queryByText(/Android/i)).not.toBeInTheDocument();
  });
});
