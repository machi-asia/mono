import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WatermarkPreview } from "./WatermarkPreview";
import { DEFAULT_WATERMARK_SETTINGS } from "@/lib/watermark-engine";

const mockLoadCorsSafeImage = vi.fn();

vi.mock("@/lib/watermark-engine", async () => {
  const actual = await vi.importActual<typeof import("@/lib/watermark-engine")>(
    "@/lib/watermark-engine"
  );
  return {
    ...actual,
    loadCorsSafeImage: (...args: unknown[]) => mockLoadCorsSafeImage(...args),
  };
});

describe("WatermarkPreview", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    mockLoadCorsSafeImage.mockReset();
  });

  it("shows clear empty-state instructions when no photo is loaded", () => {
    render(
      <WatermarkPreview
        photo={null}
        watermark={null}
        settings={DEFAULT_WATERMARK_SETTINGS}
        photoIndex={0}
        photoCount={0}
      />
    );
    expect(screen.getByText("No photo selected yet")).toBeInTheDocument();
    expect(screen.getByText("Live Preview")).toBeInTheDocument();
    expect(screen.queryByText(/On-device only/i)).not.toBeInTheDocument();
  });

  it("renders a 4K photo at full native resolution without a 1280px cap", async () => {
    mockLoadCorsSafeImage.mockResolvedValue({
      img: { naturalWidth: 3840, naturalHeight: 2160, width: 3840, height: 2160 },
      revoke: vi.fn(),
    });

    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      cb(0);
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    const mockCtx = {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: "low",
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D
    );

    render(
      <WatermarkPreview
        photo={{
          id: "p1",
          name: "hero-4k.png",
          previewUrl: "blob:hero-4k",
          source: "local",
        }}
        watermark={null}
        settings={DEFAULT_WATERMARK_SETTINGS}
        photoIndex={0}
        photoCount={1}
      />
    );

    const canvas = screen.getByLabelText("Watermark preview for hero-4k.png") as HTMLCanvasElement;
    await waitFor(() => {
      expect(canvas.width).toBe(3840);
      expect(canvas.height).toBe(2160);
    });
    expect(screen.getByText(/3840 × 2160 px/)).toBeInTheDocument();
    expect(mockCtx.imageSmoothingEnabled).toBe(true);
    expect(mockCtx.imageSmoothingQuality).toBe("high");
  });
});
