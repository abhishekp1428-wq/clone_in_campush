import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { photo } from "@/test/fixtures";
import type * as ImageModule from "@/lib/image";
import { jsonResponse, stubApi } from "@/test/http";
import type { ProfilePhoto } from "@/types";
import { PhotoGrid } from "./PhotoGrid";

// jsdom has no canvas: preparing a photo is stubbed (the real one decodes and re-encodes).
vi.mock("@/lib/image", async (importOriginal) => ({
  ...(await importOriginal<typeof ImageModule>()),
  preparePhoto: vi.fn(async () => new Blob([new Uint8Array(2048)], { type: "image/jpeg" })),
}));

const NEW = "0192f5c0-0000-7000-8000-0000000000d1";
const STORE = "https://store.test/campus-crush-media";

const asset = (status: string, extra: Record<string, unknown> = {}) => ({
  id: NEW,
  status,
  failureCode: null,
  retryable: status === "failed",
  photo: null,
  ...extra,
});

function uploadRoutes(finalState: ReturnType<typeof asset>) {
  return {
    "POST /v1/media/uploads": () =>
      jsonResponse(201, {
        asset: asset("pending_upload"),
        upload: { url: STORE, fields: { key: "k" }, expiresAt: "2026-09-25T12:10:00Z" },
      }),
    "POST /campus-crush-media": () => new Response(null, { status: 204 }),
    [`POST /v1/media/${NEW}/complete`]: () => jsonResponse(200, asset("processing")),
    [`GET /v1/media/${NEW}`]: () => jsonResponse(200, finalState),
  };
}

function Harness({ initial, onSaved }: { initial: ProfilePhoto[]; onSaved: (p: ProfilePhoto[]) => void }) {
  const [photos, setPhotos] = useState(initial);
  return (
    <PhotoGrid
      photos={photos}
      onChange={(next) => {
        setPhotos(next);
        onSaved(next);
      }}
    />
  );
}

const pick = () =>
  fireEvent.change(screen.getByTestId("photo-input"), {
    target: { files: [new File(["x"], "me.jpg", { type: "image/jpeg" })] },
  });

describe("PhotoGrid", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the main photo first and reorders and removes", () => {
    const onSaved = vi.fn();
    render(<Harness initial={[photo("a"), photo("b"), photo("c")]} onSaved={onSaved} />);
    expect(screen.getAllByText("Main")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Move photo 3 earlier" }));
    expect(onSaved).toHaveBeenLastCalledWith([photo("a"), photo("c"), photo("b")]);
    fireEvent.click(screen.getByRole("button", { name: "Move photo 2 earlier" }));
    expect(onSaved).toHaveBeenLastCalledWith([photo("c"), photo("a"), photo("b")]);
    fireEvent.click(screen.getByRole("button", { name: "Remove photo 1" }));
    expect(onSaved).toHaveBeenLastCalledWith([photo("a"), photo("b")]);
  });

  it("adds a photo once the server has processed it", async () => {
    const ready = photo(NEW);
    stubApi(uploadRoutes(asset("ready", { photo: ready })));
    const onSaved = vi.fn();
    render(<Harness initial={[photo("a")]} onSaved={onSaved} />);

    pick();
    expect(await screen.findByRole("status", { name: "Adding photo" })).toBeInTheDocument();
    await waitFor(() => expect(onSaved).toHaveBeenLastCalledWith([photo("a"), ready]));
    // It leaves with its exit animation.
    await waitFor(() =>
      expect(screen.queryByRole("status", { name: "Adding photo" })).not.toBeInTheDocument(),
    );
  });

  it("explains a photo the server refused", async () => {
    stubApi(uploadRoutes(asset("rejected", { failureCode: "not_allowed" })));
    const onSaved = vi.fn();
    render(<Harness initial={[]} onSaved={onSaved} />);

    pick();
    expect(await screen.findByRole("alert")).toHaveTextContent("community guidelines");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("lets a photo that didn't finish be retried", async () => {
    stubApi(uploadRoutes(asset("failed", { failureCode: "processing_failed" })));
    const onSaved = vi.fn();
    render(<Harness initial={[]} onSaved={onSaved} />);

    pick();
    const retry = await screen.findByRole("button", { name: "Retry" });
    expect(screen.getByText("Didn't finish")).toBeInTheDocument();

    const ready = photo(NEW);
    stubApi({
      [`POST /v1/media/${NEW}/retry`]: () => jsonResponse(200, asset("processing")),
      [`GET /v1/media/${NEW}`]: () => jsonResponse(200, asset("ready", { photo: ready })),
    });
    fireEvent.click(retry);
    await waitFor(() => expect(onSaved).toHaveBeenLastCalledWith([ready]));
    await waitFor(() => expect(screen.queryByText("Didn't finish")).not.toBeInTheDocument());
  });
});
