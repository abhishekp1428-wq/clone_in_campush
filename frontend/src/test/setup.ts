import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom has no media stack at all: `play()` is unimplemented and returns
// undefined rather than a promise, so a component that handles a refused
// autoplay would fail on a detail of the test environment instead of on
// anything it does. These two stand in for the parts jsdom leaves out.
HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
  return Promise.resolve();
};
HTMLMediaElement.prototype.pause = function pause(this: HTMLMediaElement) {};

// Vitest runs without globals, so Testing Library can't register its own cleanup.
afterEach(() => {
  cleanup();
  // A test that draws text at another size (layOut in ./layout.ts) never leaks it into the next one, even when it fails.
  document.documentElement.style.fontSize = "";
});
