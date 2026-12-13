import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/services/api";
import type { ProfilePhoto, UserProfile } from "@/types";
import EditProfile from "./EditProfile";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast }) }));

const NUMBER = "Phone numbers can't go in your profile.";
const APP = "Other apps can't go in your profile.";

const me = {
  name: "Aarushi",
  username: "aarushi",
  college: "MITS Gwalior",
  program: "Computer Science",
  year: "2nd year",
  semester: "Semester 3",
  graduationYear: "2028",
  city: "Gwalior",
  campusLocation: "Hostel",
  intention: "custom",
  customIntention: "Chai",
  interests: ["Music", "Coffee", "Books"],
  vibes: ["Calm"],
  campusRhythm: ["Library regular"],
  firstHangout: ["Campus walk"],
  prompts: [
    { q: "", a: "No question, so it isn't sent." },
    { q: "Ask me about…", a: "Old maps." },
  ],
  bio: "Tea, trees and terrible puns.",
} as unknown as UserProfile;
const photos = ["1", "2"].map((id) => ({ id, url: `https://media.test/${id}.jpg` }) as ProfilePhoto);

const app = { currentUser: me, saveProfile: vi.fn(), profilePhotos: photos, saveProfilePhotos: vi.fn() };
vi.mock("@/state/useApp", () => ({ useApp: () => app }));

async function refuse(fields: Record<string, string>) {
  app.saveProfile.mockRejectedValue(
    new ApiError({ kind: "http", status: 422, code: "profile_invalid", title: "Some answers need another look.", fields }),
  );
  render(
    <MemoryRouter>
      <EditProfile />
    </MemoryRouter>,
  );
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save changes" })));
}

/** What's said on the part of the page that starts with the heading `name`. */
const saidUnder = (name: RegExp) => {
  const section = screen.getByRole("heading", { name }).parentElement as HTMLElement;
  return within(section).queryByRole("alert")?.textContent;
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("an answer the server refuses", () => {
  it("says why on that field, until it's changed", async () => {
    await refuse({ bio: NUMBER });
    expect(toast).toHaveBeenCalledWith({ title: "Some changes need another look", description: NUMBER });
    const bio = screen.getByRole("textbox", { name: "Bio" });
    expect(bio).toHaveAccessibleDescription(NUMBER);
    fireEvent.change(bio, { target: { value: "Tea and trees." } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says it on every kind of field the campus reads", async () => {
    await refuse({
      name: NUMBER,
      city: APP,
      campusLocation: NUMBER,
      customIntention: APP,
      interests: APP,
      vibes: APP,
      campusRhythm: NUMBER,
      firstHangout: APP,
    });
    expect(screen.getByRole("textbox", { name: "Your name" })).toHaveAccessibleDescription(NUMBER);
    expect(screen.getByRole("textbox", { name: "City" })).toHaveAccessibleDescription(APP);
    for (const [heading, words] of [
      [/^Interests/, APP],
      [/^Vibe/, APP],
      [/^Campus rhythm/, NUMBER],
      [/^Ideal first hangout/, APP],
    ] as const) {
      expect(saidUnder(heading)).toBe(words);
    }
    expect(screen.getAllByRole("alert")).toHaveLength(8);
  });

  it("finds the prompt it's about, past one that wasn't sent", async () => {
    await refuse({ "prompts.0": APP });
    const [unsent, sent] = screen.getAllByRole("textbox", { name: "Prompt answer" });
    expect(unsent).not.toHaveAccessibleDescription();
    expect(sent).toHaveAccessibleDescription(APP);
    fireEvent.change(sent as HTMLElement, { target: { value: "Old maps and older trains." } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
