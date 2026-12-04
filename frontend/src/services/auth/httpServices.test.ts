import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/services/api";
import { HttpOtpService } from "@/services/otp/HttpOtpService";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { HttpAuthService } from "./HttpAuthService";

const COLLEGE = { id: "0192f5c0-0000-7000-8000-00000000c011", slug: "mits-gwalior", name: "MITS Gwalior", city: "Gwalior" };
const USER = {
  id: "0192f7a0-0000-7000-8000-000000000001",
  email: "a@mitsgwl.ac.in",
  createdAt: "2026-09-24T10:00:00Z",
  college: COLLEGE,
  humanVerified: false,
  idVerified: false,
  profileComplete: false,
};

const challengeDto = {
  challengeId: "0192f7a0-0000-7000-8000-00000000c0de",
  email: "a@mitsgwl.ac.in",
  expiresAt: "2030-01-01T00:10:00Z",
  resendAvailableAt: "2030-01-01T00:00:30Z",
  expiresInSeconds: 600,
  resendAfterSeconds: 30,
};

describe("HttpOtpService", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("starts a challenge and turns the server's timers into device-clock deadlines", async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
    const fetchMock = stubApi({ "POST /v1/auth/email/start": () => jsonResponse(200, challengeDto) });

    const challenge = await new HttpOtpService().start("A@mitsgwl.ac.in");

    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({ email: "A@mitsgwl.ac.in" });
    expect(challenge).toEqual({
      challengeId: challengeDto.challengeId,
      email: "a@mitsgwl.ac.in",
      expiresAt: 1_000_000 + 600_000,
      resendAvailableAt: 1_000_000 + 30_000,
      // Absent from the response for every ordinary sign-in, which is all of them.
      codeSupplied: false,
    });
  });

  it("carries the server's word that a code was given rather than emailed", async () => {
    // True only for a provisioned reviewer account; the screen then stops
    // telling them to check an inbox they have no way to read.
    vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
    stubApi({
      "POST /v1/auth/email/start": () =>
        jsonResponse(200, { ...challengeDto, codeSupplied: true }),
    });

    const challenge = await new HttpOtpService().start("review@example.com");

    expect(challenge.codeSupplied).toBe(true);
  });

  it("resends and verifies against the right endpoints", async () => {
    const fetchMock = stubApi({
      "POST /v1/auth/email/resend": () => jsonResponse(200, challengeDto),
      "POST /v1/auth/email/verify": () => jsonResponse(200, { user: USER, isNewUser: true }),
    });
    const service = new HttpOtpService();

    await service.resend(challengeDto.challengeId);
    const result = await service.verify(challengeDto.challengeId, "123456");

    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({ challengeId: challengeDto.challengeId });
    expect(sentBody(fetchMock.mock.calls[1]?.[1])).toEqual({
      challengeId: challengeDto.challengeId,
      code: "123456",
    });
    expect(result).toEqual({ user: USER, isNewUser: true });
  });

  it("surfaces the server's error code", async () => {
    stubApi({
      "POST /v1/auth/email/verify": () =>
        problemResponse(422, "code_invalid", { detail: "4 attempts left." }),
    });
    const error = await new HttpOtpService().verify("c", "000000").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("code_invalid");
    expect((error as ApiError).detail).toBe("4 attempts left.");
  });
});

describe("HttpAuthService", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads the signed-in student from the server", async () => {
    stubApi({ "GET /v1/auth/session": () => jsonResponse(200, { authenticated: true, user: USER }) });
    await expect(new HttpAuthService().currentSession()).resolves.toEqual(USER);
  });

  it("reports nobody when the server says so", async () => {
    stubApi({ "GET /v1/auth/session": () => jsonResponse(200, { authenticated: false, user: null }) });
    await expect(new HttpAuthService().currentSession()).resolves.toBeNull();
  });

  it("exchanges a Google credential and logs out on the server", async () => {
    const fetchMock = stubApi({
      "POST /v1/auth/google": () => jsonResponse(200, { user: USER, isNewUser: false }),
      "POST /v1/auth/logout": () => new Response(null, { status: 204 }),
    });
    const service = new HttpAuthService();
    await expect(service.signInWithGoogle("header.payload.signature")).resolves.toEqual({
      user: USER,
      isNewUser: false,
    });
    await expect(service.logOut()).resolves.toBeUndefined();
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({ credential: "header.payload.signature" });
  });
});
