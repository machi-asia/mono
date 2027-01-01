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
    MediaLibrary: ({ isOpen, modalTitle, onSelect }: any) =>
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
    fireEvent.click(screen.getByRole("button", { name: "WebP" }));

    unmount();

    // Re-mount simulates reloading the page; nothing should be wiped on hydration
    render(<HomePage />);

    expect((screen.getByLabelText("Watermark size") as HTMLInputElement).value).toBe("42");
    expect((screen.getByLabelText("Watermark opacity") as HTMLInputElement).value).toBe("65");
    expect((screen.getByLabelText("Pattern spacing") as HTMLInputElement).value).toBe("88");
    expect((screen.getByLabelText("Tilt angle") as HTMLInputElement).value).toBe("-25");
    expect(screen.getByRole("radio", { name: "Repeating Pattern" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(screen.getByRole("button", { name: "WebP" })).toHaveClass("active");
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

    // Add a photo via hidden file input
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const photoFile = new File(["img"], "sample.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [photoFile] } });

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
});
