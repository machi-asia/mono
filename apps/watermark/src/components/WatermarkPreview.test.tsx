import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WatermarkPreview } from "./WatermarkPreview";
import { DEFAULT_WATERMARK_SETTINGS } from "@/lib/watermark-engine";

describe("WatermarkPreview", () => {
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
});
