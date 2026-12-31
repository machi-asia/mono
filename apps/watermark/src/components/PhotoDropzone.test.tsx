import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PhotoDropzone } from "./PhotoDropzone";
import type { QueuedPhoto } from "@/lib/types";

const SAMPLE: QueuedPhoto[] = [
  {
    id: "p1",
    name: "beach.jpg",
    previewUrl: "blob:beach",
    source: "local",
  },
];

describe("PhotoDropzone", () => {
  it("adds files via input, previews queue, and fires remove/download callbacks", () => {
    const onAddFiles = vi.fn();
    const onRemovePhoto = vi.fn();
    const onDownloadSingle = vi.fn();
    const onOpenLibrary = vi.fn();

    render(
      <PhotoDropzone
        photos={SAMPLE}
        selectedPhotoId="p1"
        onAddFiles={onAddFiles}
        onOpenLibrary={onOpenLibrary}
        onSelectPhoto={vi.fn()}
        onRemovePhoto={onRemovePhoto}
        onClearAll={vi.fn()}
        onDownloadSingle={onDownloadSingle}
        canDownload={true}
      />
    );

    const fileInput = screen.getByLabelText("Choose photos from your device") as HTMLInputElement;
    const file = new File(["img"], "sunset.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [file] } });
    expect(onAddFiles).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Download beach.jpg" }));
    expect(onDownloadSingle).toHaveBeenCalledWith(SAMPLE[0]);

    fireEvent.click(screen.getByRole("button", { name: "Remove beach.jpg" }));
    expect(onRemovePhoto).toHaveBeenCalledWith("p1");

    fireEvent.click(screen.getByRole("button", { name: /Pick from Media Library/i }));
    expect(onOpenLibrary).toHaveBeenCalled();
  });
});
