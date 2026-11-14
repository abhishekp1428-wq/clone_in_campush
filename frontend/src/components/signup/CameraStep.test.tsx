import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider } from "@/state/AppProvider";
import { jsonResponse, problemResponse, stubApi } from "@/test/http";
import { CameraStep } from "./CameraStep";

// The AWS component can't run in jsdom: a stand-in exposes its callbacks.
// `aws.crash` makes it fail the way the real one can — by throwing while it
// renders, which `onError` never sees.
const aws = vi.hoisted(() => ({ crash: null as string | null }));

vi.mock("./liveness/RekognitionCheck", () => ({
  default: (props: { onFinished: () => void; onError: (state: string) => void }) => {
    if (aws.crash !== null) throw new Error(aws.crash);
    return (
      <div>
        <p>rekognition component</p>
        <button type="button" onClick={props.onFinished}>
          finish rekognition
        </button>
        <button type="button" onClick={() => props.onError("CAMERA_ACCESS_ERROR")}>
          deny camera
        </button>
        <button type="button" onClick={() => props.onError("MULTIPLE_FACES_ERROR")}>
          two faces
        </button>
      </div>
    );
  },
}));

const SESSION = {
  id: "0192f7a0-0000-7000-8000-0000000051e5",
  providerSessionId: "local-abc",
  region: null,
  credentials: null,
  expiresAt: "2030-01-01T00:03:00Z",
  expiresInSeconds: 180,
};
const START = "POST /v1/verification/liveness/sessions";
const RESULT = `POST /v1/verification/liveness/sessions/${SESSION.id}/result`;
const SIGNED_IN = {
  "GET /v1/auth/session": () =>
    jsonResponse(200, {
      authenticated: true,
      user: {
        id: "0192f7a0-0000-7000-8000-00000000a11c",
        email: "alice@mitsgwl.ac.in",
        createdAt: "2026-09-24T10:00:00Z",
        college: { id: "c", slug: "mits-gwalior", name: "MITS Gwalior", city: "Gwalior" },
        humanVerified: false,
        profileComplete: false,
      },
    }),
};

const localSession = () => jsonResponse(201, { ...SESSION, provider: "local_dev" });
const rekognitionSession = () =>
  jsonResponse(201, {
    ...SESSION,
    provider: "aws_rekognition",
    providerSessionId: "3f1c2a7e-9b0d-4c1e-8f5a-2d6b7c8e9f01",
    region: "ap-south-1",
    credentials: {
      accessKeyId: "ASIATEST",
      secretAccessKey: "secret",
      sessionToken: "token",
      expiration: "2030-01-01T00:15:00Z",
    },
  });

function withCamera() {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] };
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    configurable: true,
  });
  return track;
}

function renderStep() {
  const onDone = vi.fn();
  render(
    <AppProvider>
      <CameraStep onDone={onDone} />
    </AppProvider>,
  );
  return onDone;
}

describe("CameraStep", () => {
  beforeEach(() => {
    aws.crash = null;
    withCamera();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
  });

  it("explains when the browser has no camera support", () => {
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
    stubApi(SIGNED_IN);
    renderStep();
    expect(screen.getByText("This device can't do the check.")).toBeInTheDocument();
  });

  it("passes only when the server says so (local development provider)", async () => {
    const fetchMock = stubApi({
      ...SIGNED_IN,
      [START]: localSession,
      [RESULT]: () => jsonResponse(200, { status: "succeeded", reason: null, humanVerified: true }),
    });
    const onDone = renderStep();

    expect(await screen.findByText("Local development check")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Finish check" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    const calls = fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${String(url)}`);
    expect(calls).toContain(`POST /v1/verification/liveness/sessions/${SESSION.id}/result`);
  });

  it("waits while the provider is still processing", async () => {
    let asked = 0;
    stubApi({
      ...SIGNED_IN,
      [START]: localSession,
      [RESULT]: () =>
        ++asked === 1
          ? problemResponse(409, "liveness_in_progress", { retryAfter: 1 })
          : jsonResponse(200, { status: "succeeded", reason: null, humanVerified: true }),
    });
    const onDone = renderStep();
    fireEvent.click(await screen.findByRole("button", { name: "Finish check" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled(), { timeout: 3000 });
    expect(asked).toBe(2);
  });

  it("offers a fresh check after a failure", async () => {
    let sessions = 0;
    stubApi({
      ...SIGNED_IN,
      [START]: () => {
        sessions += 1;
        return localSession();
      },
      [RESULT]: () => jsonResponse(200, { status: "failed", reason: "low_confidence", humanVerified: false }),
    });
    const onDone = renderStep();
    fireEvent.click(await screen.findByRole("button", { name: "Finish check" }));

    expect(await screen.findByText("We didn't catch that.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Local development check")).toBeInTheDocument();
    expect(sessions).toBe(2);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("explains an expired check", async () => {
    stubApi({
      ...SIGNED_IN,
      [START]: localSession,
      [RESULT]: () => jsonResponse(200, { status: "expired", reason: "expired", humanVerified: false }),
    });
    renderStep();
    fireEvent.click(await screen.findByRole("button", { name: "Finish check" }));
    expect(await screen.findByText("That check timed out.")).toBeInTheDocument();
  });

  it("asks for the same decision again after a network failure", async () => {
    let asked = 0;
    let sessions = 0;
    stubApi({
      ...SIGNED_IN,
      [START]: () => {
        sessions += 1;
        return localSession();
      },
      [RESULT]: () => {
        asked += 1;
        if (asked === 1) throw new TypeError("Failed to fetch");
        return jsonResponse(200, { status: "succeeded", reason: null, humanVerified: true });
      },
    });
    const onDone = renderStep();
    fireEvent.click(await screen.findByRole("button", { name: "Finish check" }));

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(sessions).toBe(1);
  });

  it("stops offering retries once the daily limit is reached", async () => {
    stubApi({ ...SIGNED_IN, [START]: () => problemResponse(429, "rate_limited", { retryAfter: 3600 }) });
    renderStep();
    expect(await screen.findByText(/tried the check a lot today/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("runs AWS's component for Rekognition sessions and maps its errors", async () => {
    stubApi({
      ...SIGNED_IN,
      [START]: rekognitionSession,
      [RESULT]: () => jsonResponse(200, { status: "succeeded", reason: null, humanVerified: true }),
    });
    const onDone = renderStep();

    fireEvent.click(await screen.findByRole("button", { name: "two faces" }));
    expect(await screen.findByText(/only your face/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    fireEvent.click(await screen.findByRole("button", { name: "deny camera" }));
    expect(await screen.findByText("We need your camera for this check.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    fireEvent.click(await screen.findByRole("button", { name: "finish rekognition" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it("keeps a crash inside AWS's component on this step", async () => {
    // What a student sees when the provider's own bundle fails to load, or it
    // throws on a device it doesn't like: before, that replaced the whole app.
    aws.crash = "Failed to fetch dynamically imported module: /assets/liveness-D15fPkzl.js";
    stubApi({ ...SIGNED_IN, [START]: rekognitionSession });
    renderStep();

    expect(await screen.findByText("The check couldn't start.")).toBeInTheDocument();
    expect(screen.getByText(/Part of the check didn't download/)).toBeInTheDocument();
    expect(screen.getByText(/Failed to fetch dynamically imported module/)).toBeInTheDocument();
    expect(screen.queryByText("Something didn't load right.")).not.toBeInTheDocument();

    // ...and the retry starts a fresh provider session instead of leaving them stuck.
    aws.crash = null;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("rekognition component")).toBeInTheDocument();
  });
});
