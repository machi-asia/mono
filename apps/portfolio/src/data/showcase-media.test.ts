import { describe, it, expect } from "vitest";
import {
  MAIN_SHOWREEL,
  SHOWREEL_BENTO_VIDEOS,
  RENDER_STILLS,
} from "./showcase-media";

describe("showcase-media data contract", () => {
  it("exports MAIN_SHOWREEL with expected metadata and assets", () => {
    expect(MAIN_SHOWREEL).toMatchObject({
      index: "00",
      title: "Showreel 2026 — Systems & Motion",
      category: "MASTER REEL",
      duration: "01:24",
      videoUrl: "/videos/WebDev.webm",
      posterUrl: "/images/preview.webp",
      span: "wide",
      tags: ["Framer Motion", "Next.js", "3D Pipeline"],
    });
  });

  it("exports 4 SHOWREEL_BENTO_VIDEOS mapped to expected videos and posters", () => {
    expect(SHOWREEL_BENTO_VIDEOS).toHaveLength(4);

    const videoUrls = SHOWREEL_BENTO_VIDEOS.map((item) => item.videoUrl);
    const posterUrls = SHOWREEL_BENTO_VIDEOS.map((item) => item.posterUrl);
    const ids = new Set(SHOWREEL_BENTO_VIDEOS.map((item) => item.id));

    expect(ids.size).toBe(4);
    expect(videoUrls).toEqual([
      "/videos/WebDev.webm",
      "/videos/GameDev.webm",
      "/videos/Blender.webm",
      "/videos/Drawings.webm",
    ]);
    expect(posterUrls).toEqual([
      "/images/preview.webp",
      "/images/standard-hero.webp",
      "/images/tilt-hero.webp",
      "/images/standard-cut-hero.webp",
    ]);

    for (const item of SHOWREEL_BENTO_VIDEOS) {
      expect(["wide", "tall", "standard"]).toContain(item.span);
      expect(item.tags.length).toBeGreaterThan(0);
      expect(item.description.length).toBeGreaterThan(10);
    }
  });

  it("exports 4 RENDER_STILLS mapped to portfolio still images", () => {
    expect(RENDER_STILLS).toHaveLength(4);
    expect(RENDER_STILLS.map((still) => still.imageUrl)).toEqual([
      "/images/preview.webp",
      "/images/standard-hero.webp",
      "/images/tilt-hero.webp",
      "/images/standard-cut-hero.webp",
    ]);

    for (const still of RENDER_STILLS) {
      expect(still.id.length).toBeGreaterThan(0);
      expect(still.label.length).toBeGreaterThan(0);
      expect(still.modeLabel.length).toBeGreaterThan(0);
    }
  });
});
