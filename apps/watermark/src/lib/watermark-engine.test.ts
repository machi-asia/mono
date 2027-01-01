import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildWatermarkedFilename,
  computeWatermarkPlacements,
  DEFAULT_WATERMARK_SETTINGS,
  drawWatermarkedCanvas,
} from "./watermark-engine";

function makeFakeImage(width: number, height: number): HTMLImageElement {
  return { naturalWidth: width, naturalHeight: height, width, height } as HTMLImageElement;
}

describe("watermark-engine", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("defaults to lossless PNG format at max compression level", () => {
    expect(DEFAULT_WATERMARK_SETTINGS.format).toBe("image/png");
    expect(DEFAULT_WATERMARK_SETTINGS.compressionLevel).toBe(6);
  });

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

  it("sanitizes output filenames and swaps extension for lossless PNG and WebP", () => {
    expect(buildWatermarkedFilename("vacation.photo.JPG", "image/png")).toBe(
      "vacation.photo-watermarked.png"
    );
    expect(buildWatermarkedFilename("my:bad/name.jpeg", "image/webp")).toBe(
      "my_bad_name-watermarked.webp"
    );
    expect(buildWatermarkedFilename("", "image/png")).toBe("photo-watermarked.png");
  });

  it("renders at full native resolution with high-quality smoothing and pixel-snapped non-rotated coordinates", () => {
    const canvas = document.createElement("canvas");
    const drawImage = vi.fn();
    const ctx = {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: "low",
      globalAlpha: 1,
      clearRect: vi.fn(),
      drawImage,
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
    };
    vi.spyOn(canvas, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);

    const photo = makeFakeImage(3840, 2160);
    const wm = makeFakeImage(500, 250);

    drawWatermarkedCanvas(canvas, photo, wm, {
      ...DEFAULT_WATERMARK_SETTINGS,
      preset: "bottom-right",
      scale: 21,
    });

    expect(canvas.width).toBe(3840);
    expect(canvas.height).toBe(2160);
    expect(ctx.imageSmoothingEnabled).toBe(true);
    expect(ctx.imageSmoothingQuality).toBe("high");
    expect(drawImage).toHaveBeenCalledTimes(2);

    const [, dx, dy, dw, dh] = drawImage.mock.calls[1] as [unknown, number, number, number, number];
    expect(Number.isInteger(dx)).toBe(true);
    expect(Number.isInteger(dy)).toBe(true);
    expect(Number.isInteger(dw)).toBe(true);
    expect(Number.isInteger(dh)).toBe(true);
  });
});
