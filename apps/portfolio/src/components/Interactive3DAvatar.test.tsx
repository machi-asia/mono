import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import Interactive3DAvatarDefault, { Interactive3DAvatar } from "./Interactive3DAvatar";

describe("Interactive3DAvatar", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("exports named and default components and renders lazy transparent iframe with loading skeleton", () => {
    expect(Interactive3DAvatar).toBeDefined();
    expect(Interactive3DAvatarDefault).toBe(Interactive3DAvatar);

    render(<Interactive3DAvatar />);

    const wrapper = screen.getByTestId("interactive-3d-avatar");
    expect(wrapper).toHaveAttribute("data-status", "loading");
    expect(wrapper).toHaveAttribute("data-render-mode", "rendered");

    const loadingOverlay = screen.getByTestId("interactive-3d-avatar-loading");
    expect(loadingOverlay).toBeInTheDocument();
    expect(loadingOverlay).toHaveTextContent("Loading 3D scene... 0%");

    const iframe = screen.getByTestId("interactive-3d-iframe");
    expect(iframe).toHaveAttribute("src", "/models/girl/index.html");
    expect(iframe).toHaveAttribute("title", "Interactive 3D Avatar Scene");
    expect(iframe).toHaveAttribute("loading", "lazy");
  });

  it("updates progress on v3d:progress and transitions to ready on v3d:ready", () => {
    const onProgress = vi.fn();
    const onReady = vi.fn();

    render(<Interactive3DAvatar onProgress={onProgress} onReady={onReady} />);

    const iframe = screen.getByTestId("interactive-3d-iframe") as HTMLIFrameElement;
    const mockPostMessage = vi.fn();
    Object.defineProperty(iframe, "contentWindow", {
      value: { postMessage: mockPostMessage },
      configurable: true,
    });

    fireEvent.load(iframe);
    expect(mockPostMessage).toHaveBeenCalledWith({ type: "v3d:ping" }, expect.any(String));

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "v3d:progress", percentage: 64 },
          origin: window.location.origin,
        })
      );
    });

    expect(onProgress).toHaveBeenCalledWith(64);
    expect(screen.getByTestId("interactive-3d-avatar-loading")).toHaveTextContent("64%");

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "v3d:ready" },
          origin: window.location.origin,
        })
      );
    });

    expect(onReady).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("interactive-3d-avatar")).toHaveAttribute("data-status", "ready");
    expect(screen.queryByTestId("interactive-3d-avatar-loading")).not.toBeInTheDocument();
  });

  it("renders error fallback and invokes onError on v3d:error", () => {
    const onError = vi.fn();
    render(<Interactive3DAvatar onError={onError} />);

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "v3d:error", message: "Can't load the scene" },
          origin: window.location.origin,
        })
      );
    });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("interactive-3d-avatar")).toHaveAttribute("data-status", "error");
    expect(screen.getByTestId("interactive-3d-avatar-error")).toBeInTheDocument();
  });

  it("ignores cross-origin MessageEvent payloads", () => {
    const onReady = vi.fn();
    render(<Interactive3DAvatar onReady={onReady} />);

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "v3d:ready" },
          origin: "https://evil.example",
        })
      );
    });

    expect(onReady).not.toHaveBeenCalled();
    expect(screen.getByTestId("interactive-3d-avatar")).toHaveAttribute("data-status", "loading");
  });

  it("always forwards iframe-relative clamped pointermove coordinates to contentWindow", () => {
    render(<Interactive3DAvatar />);

    const iframe = screen.getByTestId("interactive-3d-iframe") as HTMLIFrameElement;
    const mockPostMessage = vi.fn();
    Object.defineProperty(iframe, "contentWindow", {
      value: { postMessage: mockPostMessage },
      configurable: true,
    });
    vi.spyOn(iframe, "getBoundingClientRect").mockReturnValue({
      left: 100,
      top: 50,
      right: 900,
      bottom: 650,
      width: 800,
      height: 600,
      x: 100,
      y: 50,
      toJSON: () => ({}),
    });

    const moveInside = new Event("pointermove") as PointerEvent;
    Object.defineProperty(moveInside, "clientX", { value: 350 });
    Object.defineProperty(moveInside, "clientY", { value: 200 });
    window.dispatchEvent(moveInside);

    expect(mockPostMessage).toHaveBeenCalledWith(
      { type: "pointermove", x: 250, y: 150 },
      expect.any(String)
    );

    const moveOutside = new Event("pointermove") as PointerEvent;
    Object.defineProperty(moveOutside, "clientX", { value: 1200 });
    Object.defineProperty(moveOutside, "clientY", { value: -20 });
    window.dispatchEvent(moveOutside);

    expect(mockPostMessage).toHaveBeenLastCalledWith(
      { type: "pointermove", x: 800, y: 0 },
      expect.any(String)
    );
  });

  it("posts v3d:setMode when renderMode changes between rendered, mesh, and wireframe", () => {
    const { rerender } = render(<Interactive3DAvatar renderMode="rendered" />);

    const iframe = screen.getByTestId("interactive-3d-iframe") as HTMLIFrameElement;
    const mockPostMessage = vi.fn();
    Object.defineProperty(iframe, "contentWindow", {
      value: { postMessage: mockPostMessage },
      configurable: true,
    });

    rerender(<Interactive3DAvatar renderMode="mesh" />);
    expect(screen.getByTestId("interactive-3d-avatar")).toHaveAttribute("data-render-mode", "mesh");
    expect(mockPostMessage).toHaveBeenCalledWith(
      { type: "v3d:setMode", mode: "mesh" },
      expect.any(String)
    );

    rerender(<Interactive3DAvatar renderMode="wireframe" />);
    expect(screen.getByTestId("interactive-3d-avatar")).toHaveAttribute(
      "data-render-mode",
      "wireframe"
    );
    expect(mockPostMessage).toHaveBeenCalledWith(
      { type: "v3d:setMode", mode: "wireframe" },
      expect.any(String)
    );
  });

  it("posts non-default initial renderMode when v3d:ready arrives", () => {
    render(<Interactive3DAvatar renderMode="wireframe" />);

    const iframe = screen.getByTestId("interactive-3d-iframe") as HTMLIFrameElement;
    const mockPostMessage = vi.fn();
    Object.defineProperty(iframe, "contentWindow", {
      value: { postMessage: mockPostMessage },
      configurable: true,
    });

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "v3d:ready" },
          origin: window.location.origin,
        })
      );
    });

    expect(mockPostMessage).toHaveBeenCalledWith(
      { type: "v3d:setMode", mode: "wireframe" },
      expect.any(String)
    );
  });
});
