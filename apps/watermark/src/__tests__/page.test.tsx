import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";
import { ExportCancelledError } from "@/lib/lossless-encoder";

const mockRenderWatermarkedBlob = vi.fn();

vi.mock("@mono/auth", () => ({
  AuthNavbar: ({ brand }: { brand: React.ReactNode }) => <nav>{brand}</nav>,
  useAuth: () => ({
    user: { id: "u1", is_anonymous: true },
    session: { access_token: "tok" },
    isLoading: false,
  }),
}));

vi.mock("@/lib/watermark-engine", async () => {
  const actual = await vi.importActual<typeof import("@/lib/watermark-engine")>(
    "@/lib/watermark-engine"
  );
  return {
    ...actual,
    renderWatermarkedBlob: (...args: unknown[]) => mockRenderWatermarkedBlob(...args),
  };
});

vi.mock("@mono/components", async () => {
  return {
    Button: ({ children, onClick, disabled, type = "button" }: any) => (
      <button type={type} disabled={disabled} onClick={onClick}>
        {children}
      </button>
    ),
    Card: ({ children }: any) => <div>{children}</div>,
    Tooltip: () => null,
    MediaLibrary: ({ isOpen, modalTitle, onSelect, onItemDeleted }: any) =>
      isOpen ? (
        <div role="dialog" aria-label={modalTitle}>
          <button
            type="button"
            onClick={() =>
              onSelect?.({
                id: "wm-1",
                name: "brand-logo.png",
                url: "https://example.com/brand-logo.png",
                type: "image",
              })
            }
          >
            Select brand-logo.png
          </button>
          <button
            type="button"
            onClick={() =>
              onItemDeleted?.({
                id: "wm-1",
                name: "brand-logo.png",
                url: "https://example.com/brand-logo.png",
                type: "image",
              })
            }
          >
            Delete brand-logo.png
          </button>
        </div>
      ) : null,
  };
});

describe("Watermark HomePage workspace", () => {
  beforeEach(() => {
    localStorage.clear();
    mockRenderWatermarkedBlob.mockReset();
  });

  it("guides users through selecting a Media Library watermark and switching to repeating pattern controls", () => {
    render(<HomePage />);

    expect(screen.getByText("Add Watermark to Photos")).toBeInTheDocument();
    expect(screen.getByText("Choose Your Watermark")).toBeInTheDocument();
    expect(screen.queryByLabelText("Pattern spacing")).not.toBeInTheDocument();

    // Only lossless PNG (default) and WebP pills should be offered (JPG removed)
    expect(screen.getByRole("button", { name: "PNG" })).toHaveClass("active");
    expect(screen.getByRole("button", { name: "WebP" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "JPG" })).not.toBeInTheDocument();

    // Lossless compression slider shows live estimated time and size reduction
    const compressionSlider = screen.getByLabelText("Compression level") as HTMLInputElement;
    expect(compressionSlider.value).toBe("6");
    const maxTimeText = screen.getByLabelText("Estimated completion time").textContent;
    expect(screen.getByLabelText("Estimated file size reduction").textContent).toMatch(/-22%/);
    fireEvent.change(compressionSlider, { target: { value: "2" } });
    expect(screen.getByLabelText("Estimated completion time").textContent).not.toBe(maxTimeText);
    expect(screen.getByLabelText("Estimated file size reduction").textContent).toMatch(/-11%/);

    // Pick watermark from Media Library popup
    fireEvent.click(screen.getByRole("button", { name: /Choose from Media Library/i }));
    fireEvent.click(screen.getByRole("button", { name: "Select brand-logo.png" }));
    expect(screen.getAllByText("brand-logo.png")).toHaveLength(2);

    // Switch preset to Repeating Pattern -> reveals spacing and tilt sliders
    fireEvent.click(screen.getByRole("radio", { name: "Repeating Pattern" }));
    expect(screen.getByLabelText("Pattern spacing")).toBeInTheDocument();
    expect(screen.getByLabelText("Tilt angle")).toBeInTheDocument();

    // Adjust scale slider
    const scaleSlider = screen.getByLabelText("Watermark size") as HTMLInputElement;
    fireEvent.change(scaleSlider, { target: { value: "40" } });
    expect(screen.getByText("40%")).toBeInTheDocument();
  });

  it("persists all sliders, lossless format, active watermark, and recently used watermarks across remounts", () => {
    const { unmount } = render(<HomePage />);

    // Select a watermark from the Media Library popup
    fireEvent.click(screen.getByRole("button", { name: /Choose from Media Library/i }));
    fireEvent.click(screen.getByRole("button", { name: "Select brand-logo.png" }));

    // Configure preset, all sliders, and format
    fireEvent.click(screen.getByRole("radio", { name: "Repeating Pattern" }));
    fireEvent.change(screen.getByLabelText("Watermark size"), { target: { value: "42" } });
    fireEvent.change(screen.getByLabelText("Watermark opacity"), { target: { value: "65" } });
    fireEvent.change(screen.getByLabelText("Pattern spacing"), { target: { value: "88" } });
    fireEvent.change(screen.getByLabelText("Tilt angle"), { target: { value: "-25" } });
    fireEvent.change(screen.getByLabelText("Compression level"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "WebP" }));

    unmount();

    // Re-mount simulates reloading the page; nothing should be wiped on hydration
    render(<HomePage />);

    expect((screen.getByLabelText("Watermark size") as HTMLInputElement).value).toBe("42");
    expect((screen.getByLabelText("Watermark opacity") as HTMLInputElement).value).toBe("65");
    expect((screen.getByLabelText("Pattern spacing") as HTMLInputElement).value).toBe("88");
    expect((screen.getByLabelText("Tilt angle") as HTMLInputElement).value).toBe("-25");
    expect((screen.getByLabelText("Compression level") as HTMLInputElement).value).toBe("3");
    expect(screen.getByRole("radio", { name: "Repeating Pattern" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(screen.getByRole("button", { name: "WebP" })).toHaveClass("active");
    expect(screen.getByLabelText("Estimated file size reduction").textContent).toMatch(/-35%/);
    expect(screen.getByLabelText("Recently used watermarks")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "brand-logo.png" })
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("shows export phase and Cancel button during lossless export and cancels cleanly", async () => {
    const createObjectURL = vi.fn(() => "blob:mock-photo");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });

    mockRenderWatermarkedBlob.mockImplementation(
      (_photo: unknown, _wmUrl: unknown, _settings: unknown, options: any) => {
        options?.onPhase?.("compressing");
        return new Promise((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => {
            reject(new ExportCancelledError());
          });
        });
      }
    );

    render(<HomePage />);

    // Pick watermark
    fireEvent.click(screen.getByRole("button", { name: /Choose from Media Library/i }));
    fireEvent.click(screen.getByRole("button", { name: "Select brand-logo.png" }));

    // Add a photo via hidden file input -> estimates switch to queued image count & savings
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const photoFile = new File([new Uint8Array(2048)], "sample.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [photoFile] } });
    expect(screen.getByLabelText("Estimated completion time").textContent).toMatch(/1 image/);
    expect(screen.getByLabelText("Estimated file size reduction").textContent).toMatch(/saved/);

    // Start export
    fireEvent.click(screen.getByRole("button", { name: "Download Watermarked Photo" }));

    await waitFor(() => {
      expect(screen.getByText(/Compressing lossless PNG…/)).toBeInTheDocument();
    });

    // Cancel export cleanly
    fireEvent.click(screen.getByRole("button", { name: /Cancel/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Download Watermarked Photo" })).toBeEnabled();
    });
    expect(screen.queryByRole("button", { name: /Cancel/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("clears active and recent watermark when deleted inside the Media Library popup", () => {
    render(<HomePage />);

    // Select a watermark so it becomes both active and recently used
    fireEvent.click(screen.getByRole("button", { name: /Choose from Media Library/i }));
    fireEvent.click(screen.getByRole("button", { name: "Select brand-logo.png" }));
    expect(screen.getByLabelText("Recently used watermarks")).toBeInTheDocument();

    // Re-open popup and simulate deleting that watermark inside it
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete brand-logo.png" }));

    expect(screen.queryByLabelText("Recently used watermarks")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Choose from Media Library/i })).toBeInTheDocument();
  });
});
