import { describe, expect, it } from "vitest";
import {
  buildWatermarkedFilename,
  computeWatermarkPlacements,
  DEFAULT_WATERMARK_SETTINGS,
} from "./watermark-engine";

describe("watermark-engine", () => {
  it("computes single corner and center watermark placements with safe margins", () => {
    const br = computeWatermarkPlacements(1000, 800, 200, 100, {
      ...DEFAULT_WATERMARK_SETTINGS,
      preset: "bottom-right",
      scale: 20,
    });
    expect(br.width).toBe(200);
    expect(br.height).toBe(100);
    expect(br.placements).toHaveLength(1);
    // marginX = 40, width/2 = 100 -> x = 860; marginY = 32, height/2 = 50 -> y = 718
    expect(br.placements[0].x).toBe(860);
    expect(br.placements[0].y).toBe(718);
    expect(br.placements[0].rotationRad).toBe(0);

    const tl = computeWatermarkPlacements(1000, 800, 200, 100, {
      ...DEFAULT_WATERMARK_SETTINGS,
      preset: "top-left",
      scale: 20,
    });
    expect(tl.placements[0].x).toBe(140);
    expect(tl.placements[0].y).toBe(82);

    const center = computeWatermarkPlacements(1000, 800, 200, 100, {
      ...DEFAULT_WATERMARK_SETTINGS,
      preset: "center",
      scale: 25,
    });
    expect(center.placements[0].x).toBe(500);
    expect(center.placements[0].y).toBe(400);
  });

  it("generates multiple rotated placements covering the image in repeating tile mode", () => {
    const tiled = computeWatermarkPlacements(1200, 900, 200, 80, {
      ...DEFAULT_WATERMARK_SETTINGS,
      preset: "tile",
      scale: 18,
      tileSpacing: 40,
      tileAngle: -30,
    });
    expect(tiled.placements.length).toBeGreaterThan(6);
    expect(tiled.placements[0].rotationRad).toBeCloseTo((-30 * Math.PI) / 180, 5);
  });

  it("sanitizes output filenames and swaps extension by chosen format", () => {
    expect(buildWatermarkedFilename("vacation.photo.JPG", "image/jpeg")).toBe(
      "vacation.photo-watermarked.jpg"
    );
    expect(buildWatermarkedFilename("my:bad/name.webp", "image/png")).toBe(
      "my_bad_name-watermarked.png"
    );
    expect(buildWatermarkedFilename("", "image/jpeg")).toBe("photo-watermarked.jpg");
  });
});
