import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocalDevCheck } from "./LocalDevCheck";
import type { CameraStatus } from "./useCamera";

const fake = vi.hoisted(() => ({ camera: "live" as CameraStatus, retry: () => {} }));
vi.mock("./useCamera", () => ({
  useCamera: () => ({ status: fake.camera, stream: null, retry: fake.retry, release: () => {} }),
}));

describe("LocalDevCheck", () => {
  beforeEach(() => {
    fake.retry = vi.fn();
  });

  it.each([
    ["busy", "Your camera is busy."],
    ["missing", "We couldn't find a camera."],
  ] as const)("says so when the camera is %s, instead of waiting for ever", (status, words) => {
    fake.camera = status;
    render(<LocalDevCheck onFinished={() => {}} />);
    expect(screen.getByText(words)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(fake.retry).toHaveBeenCalled();
  });

  it("finishes only once the camera is live", () => {
    fake.camera = "asking";
    const onFinished = vi.fn();
    const { rerender } = render(<LocalDevCheck onFinished={onFinished} />);
    expect(screen.getByRole("button", { name: "Finish check" })).toBeDisabled();
    fake.camera = "live";
    rerender(<LocalDevCheck onFinished={onFinished} />);
    fireEvent.click(screen.getByRole("button", { name: "Finish check" }));
    expect(onFinished).toHaveBeenCalled();
  });
});
