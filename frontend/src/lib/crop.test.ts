import { describe, expect, it } from "vitest";
import { clampView, coverScale, cropRect, maxZoom, POST_RATIO } from "./crop";

const frame = { width: 400, height: 500 };
const landscape = { width: 2000, height: 1000 };
const portrait = { width: 1000, height: 2000 };

describe("framing a photo", () => {
  it("starts with the photo just covering the frame", () => {
    expect(coverScale(landscape, frame)).toBe(0.5);
    expect(coverScale(portrait, frame)).toBe(0.4);
  });

  it("takes the middle of the photo at the frame's shape when left alone", () => {
    const rect = cropRect({ zoom: 1, x: 0, y: 0 }, landscape, frame);
    expect(rect).toEqual({ x: 600, y: 0, width: 800, height: 1000 });
    expect(rect.width / rect.height).toBeCloseTo(POST_RATIO);
  });

  it("moves the crop the opposite way to the photo", () => {
    // Dragging the photo right brings its left side into the frame.
    expect(cropRect({ zoom: 1, x: 100, y: 0 }, landscape, frame).x).toBe(400);
    expect(cropRect({ zoom: 1, x: -100, y: 0 }, landscape, frame).x).toBe(800);
  });

  it("zooming in takes a smaller part of the photo, at the same shape", () => {
    const rect = cropRect({ zoom: 2, x: 0, y: 0 }, landscape, frame);
    expect(rect).toEqual({ x: 800, y: 250, width: 400, height: 500 });
  });

  it("never lets a gap open up in the frame", () => {
    expect(clampView({ zoom: 1, x: 9999, y: 50 }, landscape, frame)).toEqual({
      zoom: 1,
      x: 300,
      y: 0,
    });
    expect(clampView({ zoom: 1, x: -9999, y: 0 }, landscape, frame).x).toBe(-300);
    expect(clampView({ zoom: 0.2, x: 0, y: 0 }, landscape, frame).zoom).toBe(1);
  });

  it("stays inside the photo at the furthest it can be dragged", () => {
    const edge = clampView({ zoom: 1, x: 9999, y: 0 }, landscape, frame);
    expect(cropRect(edge, landscape, frame).x).toBe(0);
    const other = clampView({ zoom: 1, x: -9999, y: 0 }, landscape, frame);
    const rect = cropRect(other, landscape, frame);
    expect(rect.x + rect.width).toBe(landscape.width);
  });

  it("stops zooming before the crop gets too small for the server", () => {
    const small = { width: 800, height: 1000 };
    expect(maxZoom(small, frame)).toBeCloseTo(800 / 240);
    const view = clampView({ zoom: 99, x: 0, y: 0 }, small, frame);
    expect(cropRect(view, small, frame).width).toBeGreaterThanOrEqual(240);
    expect(maxZoom({ width: 8000, height: 10000 }, frame)).toBe(4);
    expect(maxZoom({ width: 200, height: 250 }, frame)).toBe(1);
  });
});
