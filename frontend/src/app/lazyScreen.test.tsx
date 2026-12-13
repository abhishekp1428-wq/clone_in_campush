import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { lazyScreen, retryFailedScreens } from "./lazyScreen";

function open(load: () => Promise<{ default: () => React.ReactNode }>) {
  const Screen = lazyScreen(load);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  return render(
    <ErrorBoundary
      fallback={(reset) => (
        <button
          type="button"
          onClick={() => {
            retryFailedScreens();
            reset();
          }}
        >
          Try again
        </button>
      )}
    >
      <Suspense fallback={<p>Opening…</p>}>
        <Screen />
      </Suspense>
    </ErrorBoundary>,
  );
}

describe("a screen fetched when it's opened", () => {
  it("shows once its code arrives, and the code is fetched once", async () => {
    const load = vi.fn(async () => ({ default: () => <p>The screen</p> }));
    open(load);
    expect(await screen.findByText("The screen")).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("is fetched again when Try again is tapped after a failure, rather than failing for good", async () => {
    const load = vi
      .fn<() => Promise<{ default: () => React.ReactNode }>>()
      .mockRejectedValueOnce(new Error("Failed to fetch dynamically imported module"))
      .mockResolvedValue({ default: () => <p>The screen</p> });
    open(load);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("The screen")).toBeInTheDocument();
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });

  it("keeps failing, and saying so, while the code still can't be fetched", async () => {
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    open(load);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
