import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { livenessService } from "@/services";
import { ApiError } from "@/services/api";
import { AppProvider } from "@/state/AppProvider";
import { jsonResponse, problemResponse, stubApi } from "@/test/http";
import { CameraStep } from "./CameraStep";

// The AWS component can't run in jsdom: a stand-in exposes its callbacks.
// `aws.crash` makes it fail the way the real one can — by throwing while it
// renders, which `onError` never sees.
const aws = vi.hoisted(() => ({ crash: null as string | null }));

vi.mock("./liveness/RekognitionCheck", () => ({
  default: (props: { onFinished: () => void; onError: (state: string) => void; onCancel: () => void }) => {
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
        <button type="button" onClick={() => props.onError("DEFAULT_CAMERA_NOT_FOUND_ERROR")}>
          no camera
        </button>
        <button type="button" onClick={props.onCancel}>
          cancel rekognition
        </button>
      </div>
    );
  },
}));

// The get-ready camera has its own tests; here it's the three moments it reports.
vi.mock("./liveness/GetReady", () => ({
  GetReady: (props: { onCountdownStart: () => void; onCountdownCancel: () => void; onCounted: () => void }) => (
    <div>
      <p>get ready</p>
      <button type="button" onClick={props.onCountdownStart}>
        countdown starts
      </button>
      <button type="button" onClick={props.onCountdownCancel}>
        countdown called off
      </button>
      <button type="button" onClick={props.onCounted}>
        countdown ends
      </button>
    </div>
  ),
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
const succeeded = () => jsonResponse(200, { status: "succeeded", reason: null, humanVerified: true });

function withCamera() {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] };
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    configurable: true,
  });
}

function renderStep() {
  const onDone = vi.fn();
  const onClose = vi.fn();
  render(
    <AppProvider>
      <CameraStep onDone={onDone} onClose={onClose} />
    </AppProvider>,
  );
  return { onDone, onClose };
}

function countIn() {
  fireEvent.click(screen.getByRole("button", { name: "countdown starts" }));
  fireEvent.click(screen.getByRole("button", { name: "countdown ends" }));
}

/** Like a student: only once the button is enabled, which is when the camera is live. */
async function finishLocalCheck() {
  const finish = await screen.findByRole("button", { name: "Finish check" });
  await waitFor(() => expect(finish).toBeEnabled());
  fireEvent.click(finish);
}

function counting(fetchMock: ReturnType<typeof stubApi>, call: string) {
  return fetchMock.mock.calls.filter(([url, init]) => `${init?.method} ${String(url)}` === call).length;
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

  it("opens on the get-ready camera, full screen, with a way out", () => {
    stubApi(SIGNED_IN);
    const { onClose } = renderStep();
    expect(screen.getByText("get ready")).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 2 · Get ready")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close the check" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("asks for a session when the countdown starts, not when the step opens", async () => {
    const fetchMock = stubApi({ ...SIGNED_IN, [START]: localSession });
    renderStep();
    expect(counting(fetchMock, START)).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "countdown starts" }));
    await waitFor(() => expect(counting(fetchMock, START)).toBe(1));
  });

  it("passes only when the server says so, then says what's next", async () => {
    const fetchMock = stubApi({ ...SIGNED_IN, [START]: localSession, [RESULT]: succeeded });
    const { onDone } = renderStep();
    countIn();
    expect(await screen.findByText("Local development check")).toBeInTheDocument();
    expect(screen.getByText("Step 2 of 2 · Live check")).toBeInTheDocument();
    await finishLocalCheck();

    expect(await screen.findByRole("heading", { name: "Check passed" })).toBeInTheDocument();
    expect(counting(fetchMock, RESULT)).toBe(1);
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("keeps the session from a countdown that was called off, but never reuses one that ran", async () => {
    const fetchMock = stubApi({
      ...SIGNED_IN,
      [START]: localSession,
      [RESULT]: () => jsonResponse(200, { status: "failed", reason: "low_confidence", humanVerified: false }),
    });
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "countdown starts" }));
    await waitFor(() => expect(counting(fetchMock, START)).toBe(1));
    fireEvent.click(screen.getByRole("button", { name: "countdown called off" }));
    fireEvent.click(screen.getByRole("button", { name: "countdown starts" }));
    fireEvent.click(screen.getByRole("button", { name: "countdown ends" }));
    await finishLocalCheck();
    expect(counting(fetchMock, START)).toBe(1);

    expect(await screen.findByRole("heading", { name: "Not this time" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("get ready")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "countdown starts" }));
    await waitFor(() => expect(counting(fetchMock, START)).toBe(2));
  });

  it("gives the camera a moment between the get-ready step and the check", async () => {
    stubApi({ ...SIGNED_IN, [START]: localSession });
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "countdown starts" }));
    await waitFor(() => expect(screen.queryByText("get ready")).toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 50)); // the session has arrived
    fireEvent.click(screen.getByRole("button", { name: "countdown ends" }));
    expect(screen.getByText("Getting your check ready…")).toBeInTheDocument();
    expect(screen.queryByText("Local development check")).not.toBeInTheDocument();
    expect(await screen.findByText("Local development check")).toBeInTheDocument();
  });

  it("waits for a slow session when the countdown ends first", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    stubApi({
      ...SIGNED_IN,
      [START]: async () => {
        await gate;
        return localSession();
      },
    });
    renderStep();
    countIn();
    expect(await screen.findByText("Getting your check ready…")).toBeInTheDocument();
    release();
    expect(await screen.findByText("Local development check")).toBeInTheDocument();
  });

  it("waits while the provider is still processing", async () => {
    let asked = 0;
    stubApi({
      ...SIGNED_IN,
      [START]: localSession,
      [RESULT]: () =>
        ++asked === 1 ? problemResponse(409, "liveness_in_progress", { retryAfter: 1 }) : succeeded(),
    });
    renderStep();
    countIn();
    await finishLocalCheck();
    expect(screen.getByText("Video sent to Amazon")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Check passed" }, { timeout: 3000 })).toBeInTheDocument();
    expect(asked).toBe(2);
  });

  it("says it's still checking when the provider takes too long, and asks again for the same check", async () => {
    stubApi({ ...SIGNED_IN, [START]: localSession, [RESULT]: succeeded });
    const decide = vi.spyOn(livenessService, "decide");
    decide.mockRejectedValueOnce(
      new ApiError({ kind: "http", status: 409, code: "liveness_in_progress", title: "Still processing" }),
    );
    renderStep();
    countIn();
    await finishLocalCheck();
    expect(await screen.findByRole("heading", { name: "Still checking" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByRole("heading", { name: "Check passed" })).toBeInTheDocument();
    expect(decide).toHaveBeenCalledTimes(2);
    expect(decide.mock.calls[0]?.[0]).toBe(SESSION.id);
    expect(decide.mock.calls[1]?.[0]).toBe(SESSION.id);
  });

  it("explains an expired check and starts a new one", async () => {
    stubApi({
      ...SIGNED_IN,
      [START]: localSession,
      [RESULT]: () => jsonResponse(200, { status: "expired", reason: "expired", humanVerified: false }),
    });
    renderStep();
    countIn();
    await finishLocalCheck();
    expect(await screen.findByText("That check timed out.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start a new check" }));
    expect(await screen.findByText("get ready")).toBeInTheDocument();
  });

  it("asks for the same decision again after a network failure", async () => {
    let asked = 0;
    const fetchMock = stubApi({
      ...SIGNED_IN,
      [START]: localSession,
      [RESULT]: () => {
        asked += 1;
        if (asked === 1) throw new TypeError("Failed to fetch");
        return succeeded();
      },
    });
    renderStep();
    countIn();
    await finishLocalCheck();

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Check passed" })).toBeInTheDocument();
    expect(counting(fetchMock, START)).toBe(1);
  });

  it("stops offering retries once the daily limit is reached", async () => {
    stubApi({ ...SIGNED_IN, [START]: () => problemResponse(429, "rate_limited", { retryAfter: 3600 }) });
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "countdown starts" }));
    expect(await screen.findByText(/tried the check a lot today/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("moves on when the server says they're already verified", async () => {
    stubApi({ ...SIGNED_IN, [START]: () => problemResponse(409, "already_human_verified") });
    const { onDone } = renderStep();
    countIn();
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it("runs AWS's component for Rekognition sessions and maps its errors", async () => {
    stubApi({ ...SIGNED_IN, [START]: rekognitionSession, [RESULT]: succeeded });
    renderStep();
    countIn();

    expect(await screen.findByText("Checked by Amazon Rekognition")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "two faces" }));
    expect(await screen.findByText(/only your face/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    countIn();
    fireEvent.click(await screen.findByRole("button", { name: "deny camera" }));
    expect(await screen.findByText("We need your camera for this check.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    countIn();
    fireEvent.click(await screen.findByRole("button", { name: "finish rekognition" }));
    expect(await screen.findByRole("heading", { name: "Check passed" })).toBeInTheDocument();
  });

  it("treats AWS not finding the camera as a hiccup, not a refusal", async () => {
    // Our camera worked a moment ago, so this is the hand-over, not permissions.
    stubApi({ ...SIGNED_IN, [START]: rekognitionSession });
    renderStep();
    countIn();
    fireEvent.click(await screen.findByRole("button", { name: "no camera" }));
    expect(await screen.findByText(/camera didn't start/)).toBeInTheDocument();
    expect(screen.queryByText("We need your camera for this check.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("get ready")).toBeInTheDocument();
  });

  it("goes back to get-ready when the student stops AWS's check, with a fresh session next time", async () => {
    const fetchMock = stubApi({ ...SIGNED_IN, [START]: rekognitionSession });
    renderStep();
    countIn();
    fireEvent.click(await screen.findByRole("button", { name: "cancel rekognition" }));
    expect(await screen.findByText("get ready")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "countdown starts" }));
    await waitFor(() => expect(counting(fetchMock, START)).toBe(2));
  });

  it("keeps a crash inside AWS's component on this step", async () => {
    // What a student sees when the provider's own bundle fails to load, or it
    // throws on a device it doesn't like: before, that replaced the whole app.
    aws.crash = "Failed to fetch dynamically imported module: /assets/liveness-D15fPkzl.js";
    stubApi({ ...SIGNED_IN, [START]: rekognitionSession });
    renderStep();
    countIn();

    expect(await screen.findByText("The check couldn't start.")).toBeInTheDocument();
    expect(screen.getByText(/Part of the check didn't download/)).toBeInTheDocument();
    expect(screen.getByText(/Failed to fetch dynamically imported module/)).toBeInTheDocument();
    expect(screen.queryByText("Something didn't load right.")).not.toBeInTheDocument();

    // ...and the retry goes back to get-ready for a fresh provider session.
    aws.crash = null;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    countIn();
    expect(await screen.findByText("rekognition component")).toBeInTheDocument();
  });
});
