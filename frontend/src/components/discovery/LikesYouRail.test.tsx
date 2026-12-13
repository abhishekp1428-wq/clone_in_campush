import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DiscoveryProfile, ProfileId } from "@/types";
import { LikesYouRail } from "./LikesYouRail";

const asha: DiscoveryProfile = {
  id: "5f0d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7d" as ProfileId,
  name: "Asha",
  username: "asha",
  age: 20,
  college: "Test College",
  city: "Gwalior",
  campusLocation: "",
  bio: "",
  prompts: [],
  photos: ["https://example.test/asha.jpg"],
  thumbnails: ["https://example.test/asha-small.jpg"],
  interests: [],
  vibes: [],
  campusRhythm: [],
  intention: "casual_dating" as DiscoveryProfile["intention"],
  customIntention: "",
  firstHangout: [],
  verified: true,
};

describe("the Likes You rail", () => {
  it("shows a paid student everyone, and nothing hidden", () => {
    render(<LikesYouRail profiles={[asha]} hidden={0} onOpen={vi.fn()} onSeeAll={vi.fn()} />);
    expect(screen.getByText("1 person likes you")).toBeTruthy();
    expect(screen.queryByText(/Crush shows you everyone/)).toBeNull();
  });

  it("shows Free the newest, counts the rest, and has no photo to give away", () => {
    const seeAll = vi.fn();
    const { container } = render(
      <LikesYouRail profiles={[asha]} hidden={5} onOpen={vi.fn()} onSeeAll={seeAll} />,
    );
    expect(screen.getByText("6 people like you")).toBeTruthy();
    // Three tiles stand for five people: the last one carries the rest.
    expect(screen.getByText("+3")).toBeTruthy();
    // The only image is the one person Free may see.
    const images = [...container.querySelectorAll("img")].map((img) => img.getAttribute("src"));
    expect(images.every((src) => src === null || src.includes("asha"))).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /5 more people like you/ }));
    expect(seeAll).toHaveBeenCalledTimes(1);
  });

  it("draws each face from the small copy of the photo, fetched only as the rail scrolls near it", () => {
    const { container } = render(
      <LikesYouRail profiles={[asha]} hidden={0} onOpen={vi.fn()} onSeeAll={vi.fn()} />,
    );
    const face = container.querySelector("img");
    expect(face?.getAttribute("src")).toBe("https://example.test/asha-small.jpg");
    expect(face?.getAttribute("loading")).toBe("lazy");
  });

  it("still shows the count when the one visible person was answered", () => {
    render(<LikesYouRail profiles={[]} hidden={2} onOpen={vi.fn()} onSeeAll={vi.fn()} />);
    expect(screen.getByText("2 people like you")).toBeTruthy();
  });

  it("is absent when nobody likes the student yet", () => {
    const { container } = render(
      <LikesYouRail profiles={[]} hidden={0} onOpen={vi.fn()} onSeeAll={vi.fn()} />,
    );
    expect(container.innerHTML).toBe("");
  });
});
