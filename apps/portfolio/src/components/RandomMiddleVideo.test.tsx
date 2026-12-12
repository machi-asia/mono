import { render, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import RandomMiddleVideoDefault, {
  RandomMiddleVideo,
  computeRandomMiddleTime,
} from "./RandomMiddleVideo";

describe("computeRandomMiddleTime", () => {
  it("returns null for invalid or non-positive durations", () => {
    expect(computeRandomMiddleTime(0)).toBeNull();
    expect(computeRandomMiddleTime(-5)).toBeNull();
    expect(computeRandomMiddleTime(Number.NaN)).toBeNull();
    expect(computeRandomMiddleTime(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("maps random values onto [0.25 * duration, 0.75 * duration]", () => {
    expect(computeRandomMiddleTime(100, () => 0)).toBe(25);
    expect(computeRandomMiddleTime(100, () => 0.5)).toBe(50);
    expect(computeRandomMiddleTime(100, () => 1)).toBe(75);
    expect(computeRandomMiddleTime(80, () => -2)).toBe(20);
    expect(computeRandomMiddleTime(80, () => 3)).toBe(60);
  });
});

describe("RandomMiddleVideo", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("exports named and default components, seeks into [25%, 75%] once on loadedmetadata, and calls play", () => {
    expect(RandomMiddleVideo).toBeDefined();
    expect(RandomMiddleVideoDefault).toBe(RandomMiddleVideo);

    vi.spyOn(Math, "random").mockReturnValue(0.5);

    const { container } = render(
      <RandomMiddleVideo
        src="/videos/WebDev.webm"
        ariaLabel="SAMS+ preview video"
        className="centra-frame-media"
      />
    );

    const video = container.querySelector("video") as HTMLVideoElement;
    expect(video).toBeInTheDocument();
    expect(video).toHaveAttribute("src", "/videos/WebDev.webm");
    expect(video).toHaveAttribute("aria-label", "SAMS+ preview video");
    expect(video).toHaveAttribute("preload", "metadata");
    expect(video).not.toHaveAttribute("autoplay");
    expect(video).toHaveClass("centra-frame-media");
    expect(video.muted).toBe(true);

    const playMock = vi.fn().mockResolvedValue(undefined);
    video.play = playMock;
    Object.defineProperty(video, "duration", { value: 100, configurable: true });

    fireEvent.loadedMetadata(video);
    expect(video.currentTime).toBe(50);
    expect(playMock).toHaveBeenCalledTimes(1);

    // Subsequent durationchange must not re-seek once seeked
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    fireEvent.durationChange(video);
    expect(video.currentTime).toBe(50);
    expect(playMock).toHaveBeenCalledTimes(2);
  });

  it("seeks and plays immediately on mount when readyState >= 1 (HAVE_METADATA)", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.2);

    const protoPlay = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockResolvedValue(undefined);
    const readySpy = vi
      .spyOn(HTMLMediaElement.prototype, "readyState", "get")
      .mockReturnValue(1);
    const durationSpy = vi
      .spyOn(HTMLMediaElement.prototype, "duration", "get")
      .mockReturnValue(100);

    const { container } = render(
      <RandomMiddleVideo src="/videos/GameDev.webm" ariaLabel="Unity preview" />
    );

    const video = container.querySelector("video") as HTMLVideoElement;
    expect(video.currentTime).toBeCloseTo(35, 5);
    expect(protoPlay).toHaveBeenCalledTimes(1);

    readySpy.mockRestore();
    durationSpy.mockRestore();
  });
});
