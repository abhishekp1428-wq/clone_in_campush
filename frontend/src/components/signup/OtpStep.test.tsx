import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OtpChallenge } from "@/services";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { OtpStep } from "./OtpStep";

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

function challenge(overrides: Partial<OtpChallenge> = {}): OtpChallenge {
  return {
    challengeId: "0192f7a0-0000-7000-8000-00000000c0de",
    email: "a@mitsgwl.ac.in",
    expiresAt: Date.now() + 600_000,
    resendAvailableAt: Date.now(),
    codeSupplied: false,
    ...overrides,
  };
}

const freshChallengeDto = {
  challengeId: "0192f7a0-0000-7000-8000-00000000beef",
  email: "a@mitsgwl.ac.in",
  expiresAt: "2030-01-01T00:10:00Z",
  resendAvailableAt: "2030-01-01T00:00:30Z",
  expiresInSeconds: 600,
  resendAfterSeconds: 30,
};

function renderStep(props: Partial<Parameters<typeof OtpStep>[0]> = {}) {
  const onVerified = vi.fn();
  render(
    <OtpStep challenge={challenge()} onVerified={onVerified} onChangeEmail={vi.fn()} {...props} />,
  );
  return { onVerified };
}

const typeCode = (code: string) =>
  fireEvent.change(screen.getByLabelText("Digit 1 of 6"), { target: { value: code } });

describe("OtpStep", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says why the account was refused, and stops asking for the code", async () => {
    // The code was right; the account still can't be used. "We couldn't check
    // that code" sent students back to an inbox that was never the problem,
    // and the server's own reason never reached the screen at all.
    stubApi({
      "POST /v1/auth/email/verify": () =>
        problemResponse(403, "account_suspended", {
          title: "This account is suspended.",
          detail: "Contact support if you think this is a mistake.",
        }),
    });
    renderStep();

    typeCode("123456");

    expect(await screen.findByText("We can't sign you in.")).toBeInTheDocument();
    expect(screen.getByText(/This account is suspended\./)).toBeInTheDocument();
    expect(screen.queryByText("You can't do that.")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Digit 1 of 6")).toBeDisabled();
    // And no offer to send another: another code would be refused the same way.
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Resend code" })).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Another code won't change this.")).toBeInTheDocument();
  });

  it("signs in with the right code", async () => {
    const fetchMock = stubApi({
      "POST /v1/auth/email/verify": () => jsonResponse(200, { user: USER, isNewUser: true }),
    });
    const { onVerified } = renderStep();

    typeCode("123456");

    expect(await screen.findByText("Verified")).toBeInTheDocument();
    await waitFor(() => expect(onVerified).toHaveBeenCalledWith({ user: USER, isNewUser: true }), {
      timeout: 2000,
    });
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toMatchObject({ code: "123456" });
  });

  it("says how many attempts are left after a wrong code", async () => {
    stubApi({
      "POST /v1/auth/email/verify": () =>
        problemResponse(422, "code_invalid", { detail: "4 attempts left." }),
    });
    renderStep();

    typeCode("000000");

    expect(await screen.findByText("That code doesn't look right.")).toBeInTheDocument();
    expect(screen.getByText("4 attempts left.")).toBeInTheDocument();
    expect(screen.getByLabelText("Digit 1 of 6")).toHaveValue("");
  });

  it("shows an expired code and replaces it on resend", async () => {
    const fetchMock = stubApi({
      "POST /v1/auth/email/verify": () => problemResponse(410, "code_expired"),
      "POST /v1/auth/email/resend": () => jsonResponse(200, freshChallengeDto),
    });
    renderStep();

    typeCode("123456");
    expect(await screen.findByText("This code has expired.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Resend code" }));
    await waitFor(() => expect(screen.queryByText("This code has expired.")).not.toBeInTheDocument());
    expect(fetchMock.mock.calls.map(([, init]) => init?.method)).toEqual(["POST", "POST"]);
    expect(screen.getByLabelText("Digit 1 of 6")).toBeEnabled();
  });

  it("starts over with a fresh code after too many wrong ones", async () => {
    const fetchMock = stubApi({
      "POST /v1/auth/email/verify": () =>
        problemResponse(429, "code_attempts_exhausted", { retryAfter: 30 }),
      "POST /v1/auth/email/start": () => jsonResponse(200, freshChallengeDto),
    });
    renderStep({ challenge: challenge({ resendAvailableAt: Date.now() + 30_000 }) });

    typeCode("000000");
    expect(await screen.findByText("Too many wrong codes.")).toBeInTheDocument();

    // The resend cooldown doesn't apply to starting over.
    fireEvent.click(screen.getByRole("button", { name: "Resend code" }));
    await waitFor(() => expect(screen.queryByText("Too many wrong codes.")).not.toBeInTheDocument());
    expect(sentBody(fetchMock.mock.calls[1]?.[1])).toEqual({ email: "a@mitsgwl.ac.in" });
  });

  it("keeps the code usable when the check itself fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    renderStep();

    typeCode("123456");

    expect(await screen.findByText("We couldn't check that code.")).toBeInTheDocument();
    expect(screen.getByText(/offline/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Digit 1 of 6")).toBeEnabled();
  });

  it("counts down to resend from the server's cooldown", () => {
    stubApi({});
    renderStep({ challenge: challenge({ resendAvailableAt: Date.now() + 30_000 }) });
    expect(screen.getByText("Resend in 0:30")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resend code" })).not.toBeInTheDocument();
  });

  it("tells a reviewer to type the code they were given, with no inbox to check", () => {
    // The one account whose code is handed over rather than emailed. Told to
    // check an inbox they don't have, a payment gateway's reviewer waits, hits
    // Resend, and marks the app as broken.
    render(<OtpStep challenge={challenge({ codeSupplied: true })} onVerified={vi.fn()} onChangeEmail={vi.fn()} />);

    expect(screen.getByText("Enter your code.")).toBeInTheDocument();
    expect(screen.getByText(/code you were given/)).toBeInTheDocument();
    expect(screen.getByText("No email is sent for this account.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Resend/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Check your inbox.")).not.toBeInTheDocument();
  });
});
