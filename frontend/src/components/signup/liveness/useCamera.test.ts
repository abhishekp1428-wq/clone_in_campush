import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUSY_RETRIES_MS, cameraProblem, useCamera } from "./useCamera";

function fakeStream() {
  const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];
  return { stream: { getTracks: () => tracks } as unknown as MediaStream, tracks };
}

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

let getUserMedia: ReturnType<typeof vi.fn>;

beforeEach(() => {
  getUserMedia = vi.fn();
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
});
afterEach(() => {
  Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
});

describe("cameraProblem", () => {
  it.each([
    ["NotAllowedError", "denied"],
    ["SecurityError", "denied"],
    ["NotFoundError", "missing"],
    ["OverconstrainedError", "missing"],
    ["NotReadableError", "busy"],
    ["AbortError", "busy"],
    ["SomethingElse", "busy"],
  ])("%s is %s", (name, problem) => {
    expect(cameraProblem(new DOMException("x", name))).toBe(problem);
  });

  it("treats anything that isn't a DOMException as busy", () => {
    expect(cameraProblem(new Error("x"))).toBe("busy");
  });
});

describe("useCamera", () => {
  it("asks for the front camera without sound, then goes live", async () => {
    const { stream } = fakeStream();
    getUserMedia.mockResolvedValue(stream);
    const { result } = renderHook(() => useCamera());
    expect(result.current.status).toBe("asking");
    await waitFor(() => expect(result.current.status).toBe("live"));
    expect(result.current.stream).toBe(stream);
    expect(getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
  });

  it("says why when the camera can't be had, and asks again on retry", async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException("no", "NotAllowedError"));
    const { stream } = fakeStream();
    getUserMedia.mockResolvedValueOnce(stream);
    const { result } = renderHook(() => useCamera());
    await waitFor(() => expect(result.current.status).toBe("denied"));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("live"));
  });

  it("stops every track when it unmounts", async () => {
    const { stream, tracks } = fakeStream();
    getUserMedia.mockResolvedValue(stream);
    const { result, unmount } = renderHook(() => useCamera());
    await waitFor(() => expect(result.current.status).toBe("live"));
    unmount();
    for (const track of tracks) expect(track.stop).toHaveBeenCalled();
  });

  it("stops a stream that arrives after it unmounted", async () => {
    const { stream, tracks } = fakeStream();
    let resolve: (value: MediaStream) => void = () => {};
    getUserMedia.mockReturnValue(new Promise<MediaStream>((r) => (resolve = r)));
    const { unmount } = renderHook(() => useCamera());
    unmount();
    await act(async () => resolve(stream));
    for (const track of tracks) expect(track.stop).toHaveBeenCalled();
  });

  it("lets the camera go while the page is hidden, and asks again on return", async () => {
    const first = fakeStream();
    const second = fakeStream();
    getUserMedia.mockResolvedValueOnce(first.stream).mockResolvedValueOnce(second.stream);
    const { result } = renderHook(() => useCamera());
    await waitFor(() => expect(result.current.status).toBe("live"));

    act(() => setVisibility("hidden"));
    expect(result.current.status).toBe("paused");
    expect(result.current.stream).toBeNull();
    for (const track of first.tracks) expect(track.stop).toHaveBeenCalled();

    act(() => setVisibility("visible"));
    await waitFor(() => expect(result.current.status).toBe("live"));
    expect(result.current.stream).toBe(second.stream);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
  });

  it("releases on request", async () => {
    const { stream, tracks } = fakeStream();
    getUserMedia.mockResolvedValue(stream);
    const { result } = renderHook(() => useCamera());
    await waitFor(() => expect(result.current.status).toBe("live"));
    act(() => result.current.release());
    expect(result.current.stream).toBeNull();
    for (const track of tracks) expect(track.stop).toHaveBeenCalled();
  });

  it("tries again by itself while a camera that was just let go is still busy", async () => {
    vi.useFakeTimers();
    try {
      const { stream } = fakeStream();
      getUserMedia
        .mockRejectedValueOnce(new DOMException("Could not start video source", "NotReadableError"))
        .mockRejectedValueOnce(new DOMException("Could not start video source", "NotReadableError"))
        .mockResolvedValueOnce(stream);
      const { result } = renderHook(() => useCamera());
      await act(async () => {});
      expect(result.current.status).toBe("asking");
      for (const wait of BUSY_RETRIES_MS) await act(async () => vi.advanceTimersByTime(wait));
      expect(result.current.status).toBe("live");
      expect(getUserMedia).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("also tries again while a camera that was just let go reads as not there", async () => {
    // Seen in Edge under load, straight after the get-ready camera handed over.
    vi.useFakeTimers();
    try {
      const { stream } = fakeStream();
      getUserMedia
        .mockRejectedValueOnce(new DOMException("Requested device not found", "NotFoundError"))
        .mockResolvedValueOnce(stream);
      const { result } = renderHook(() => useCamera());
      await act(async () => {});
      expect(result.current.status).toBe("asking");
      for (const wait of BUSY_RETRIES_MS) await act(async () => vi.advanceTimersByTime(wait));
      expect(result.current.status).toBe("live");
    } finally {
      vi.useRealTimers();
    }
  });

  it("says the camera is busy once the retries run out, and never retries a refusal", async () => {
    vi.useFakeTimers();
    try {
      getUserMedia.mockRejectedValue(new DOMException("busy", "NotReadableError"));
      const { result } = renderHook(() => useCamera());
      await act(async () => {});
      for (const wait of BUSY_RETRIES_MS) await act(async () => vi.advanceTimersByTime(wait));
      expect(result.current.status).toBe("busy");
      expect(getUserMedia).toHaveBeenCalledTimes(BUSY_RETRIES_MS.length + 1);

      getUserMedia.mockReset();
      getUserMedia.mockRejectedValue(new DOMException("no", "NotAllowedError"));
      act(() => result.current.retry());
      await act(async () => {});
      expect(result.current.status).toBe("denied");
      expect(getUserMedia).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
