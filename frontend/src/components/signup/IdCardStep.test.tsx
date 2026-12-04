import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import type * as Image from "@/lib/image";
import { IdCardStep } from "./IdCardStep";

type ImageModule = typeof Image;

vi.mock("@/lib/image", async (original) => ({
  ...(await original<ImageModule>()),
  prepareCardPhoto: vi.fn(async () => new Blob(["jpeg"], { type: "image/jpeg" })),
  toBase64: vi.fn(async () => "anBlZw=="),
}));

const SEND = "POST /v1/verification/id-card";
const answer = (overrides: Record<string, unknown> = {}) =>
  jsonResponse(200, {
    status: "approved",
    kind: "college_id",
    reason: null,
    message: null,
    submittedAt: "2026-12-04T10:00:00Z",
    decidedAt: "2026-12-04T10:00:02Z",
    ...overrides,
  });

async function takePhoto() {
  const input = screen.getByTestId("id-card-input");
  fireEvent.change(input, {
    target: { files: [new File(["x"], "card.jpg", { type: "image/jpeg" })] },
  });
  await screen.findByAltText("The card you're about to send");
}

afterEach(() => {
  vi.unstubAllGlobals();
  URL.createObjectURL = (() => "blob:test") as typeof URL.createObjectURL;
});
URL.createObjectURL = (() => "blob:test") as typeof URL.createObjectURL;
URL.revokeObjectURL = () => undefined;

describe("the card check", () => {
  it("is approved at once and moves on", async () => {
    const fetchMock = stubApi({ [SEND]: () => answer() });
    const onDone = vi.fn();
    render(<IdCardStep onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: /College ID/ }));
    await takePhoto();
    fireEvent.click(screen.getByRole("button", { name: "Check my card" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({
      kind: "college_id",
      photo: "anBlZw==",
      dateOfBirth: null,
    });
  });

  it("asks a library card for a date of birth before it can be sent", async () => {
    const fetchMock = stubApi({ [SEND]: () => answer({ kind: "library_card" }) });
    render(<IdCardStep onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Library card/ }));
    await takePhoto();
    const send = screen.getByRole("button", { name: "Check my card" });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "07" } });
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "03" } });
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2004" } });
    expect(send).toBeEnabled();
    fireEvent.click(send);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toMatchObject({ dateOfBirth: "2004-03-07" });
  });

  it("says why a card wasn't accepted and offers a retake", async () => {
    stubApi({
      [SEND]: () =>
        answer({
          status: "rejected",
          reason: "roll_mismatch",
          message: "The roll number on this card isn't the one in your address.",
        }),
    });
    const onDone = vi.fn();
    render(<IdCardStep onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: /College ID/ }));
    await takePhoto();
    fireEvent.click(screen.getByRole("button", { name: "Check my card" }));
    expect(await screen.findByText(/isn't the one in your address/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Take it again/ })).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("goes back to the live check when the server asks for it", async () => {
    stubApi({ [SEND]: () => problemResponse(403, "human_verification_required") });
    const onNeedsLiveCheck = vi.fn();
    render(<IdCardStep onDone={vi.fn()} onNeedsLiveCheck={onNeedsLiveCheck} />);
    fireEvent.click(screen.getByRole("button", { name: /College ID/ }));
    await takePhoto();
    fireEvent.click(screen.getByRole("button", { name: "Check my card" }));
    await waitFor(() => expect(onNeedsLiveCheck).toHaveBeenCalled());
  });
});
