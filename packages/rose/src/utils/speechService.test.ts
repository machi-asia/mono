import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  TRANSFORMERS_CDN_URL,
  getWhisperPipeline,
  setTransformersLoader,
  resetWhisperPipeline,
  createClientWhisperRecorder,
  type TransformersModule,
} from "./speechService";

describe("speechService client-whisper loader", () => {
  const originalWindow = globalThis.window;
  const originalNavigator = globalThis.navigator;

  beforeEach(() => {
    resetWhisperPipeline();
  });

  afterEach(() => {
    resetWhisperPipeline();
    vi.restoreAllMocks();
    if (originalWindow === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = originalWindow;
    }
    if (originalNavigator === undefined) {
      delete (globalThis as any).navigator;
    } else {
      Object.defineProperty(globalThis, "navigator", {
        value: originalNavigator,
        configurable: true,
        writable: true,
      });
    }
  });

  it("targets the pinned @huggingface/transformers 4.2.0 CDN ESM URL", () => {
    expect(TRANSFORMERS_CDN_URL).toBe(
      "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.2.0/+esm"
    );
  });

  it("loads whisper-tiny via injected loader and configures single-threaded WASM env", async () => {
    const mockModel = vi.fn().mockResolvedValue({ text: "hello" });
    const mockPipeline = vi.fn().mockResolvedValue(mockModel);
    const mockEnv: TransformersModule["env"] = {
      allowLocalModels: true,
      useBrowserCache: false,
      backends: {
        onnx: {
          wasm: {
            numThreads: 4,
            proxy: true,
          },
        },
      },
    };
    const mockLoader = vi.fn().mockResolvedValue({
      pipeline: mockPipeline,
      env: mockEnv,
    });

    setTransformersLoader(mockLoader);

    const onModelLoading = vi.fn();
    const onModelReady = vi.fn();

    const model = await getWhisperPipeline(onModelLoading, onModelReady);

    expect(mockLoader).toHaveBeenCalledTimes(1);
    expect(onModelLoading).toHaveBeenCalledTimes(1);
    expect(onModelReady).toHaveBeenCalledTimes(1);

    expect(mockEnv.allowLocalModels).toBe(false);
    expect(mockEnv.useBrowserCache).toBe(true);
    expect(mockEnv.backends?.onnx?.wasm?.numThreads).toBe(1);
    expect(mockEnv.backends?.onnx?.wasm?.proxy).toBe(false);

    expect(mockPipeline).toHaveBeenCalledWith(
      "automatic-speech-recognition",
      "onnx-community/whisper-tiny",
      expect.objectContaining({
        dtype: "q4",
        device: "wasm",
        progress_callback: expect.any(Function),
      })
    );
    expect(model).toBe(mockModel);
  });

  it("deduplicates concurrent loads and caches the resolved pipeline", async () => {
    const mockModel = vi.fn();
    let resolveLoader!: (mod: TransformersModule) => void;
    const loaderPromise = new Promise<TransformersModule>((resolve) => {
      resolveLoader = resolve;
    });
    const mockPipeline = vi.fn().mockResolvedValue(mockModel);
    const mockLoader = vi.fn().mockReturnValue(loaderPromise);

    setTransformersLoader(mockLoader);

    const p1 = getWhisperPipeline();
    const p2 = getWhisperPipeline();

    resolveLoader({
      pipeline: mockPipeline,
      env: { allowLocalModels: true, useBrowserCache: false },
    });

    const [r1, r2] = await Promise.all([p1, p2]);
    const r3 = await getWhisperPipeline();

    expect(mockLoader).toHaveBeenCalledTimes(1);
    expect(mockPipeline).toHaveBeenCalledTimes(1);
    expect(r1).toBe(mockModel);
    expect(r2).toBe(mockModel);
    expect(r3).toBe(mockModel);
  });

  it("clears pending promise on loader failure so subsequent calls can retry", async () => {
    const mockModel = vi.fn();
    const mockLoader = vi
      .fn()
      .mockRejectedValueOnce(new Error("CDN unavailable"))
      .mockResolvedValueOnce({
        pipeline: vi.fn().mockResolvedValue(mockModel),
        env: { allowLocalModels: true, useBrowserCache: false },
      });

    setTransformersLoader(mockLoader);

    await expect(getWhisperPipeline()).rejects.toThrow("CDN unavailable");

    const retryResult = await getWhisperPipeline();
    expect(retryResult).toBe(mockModel);
    expect(mockLoader).toHaveBeenCalledTimes(2);
  });

  it("throws when default loader is invoked outside a browser environment", async () => {
    delete (globalThis as any).window;

    await expect(getWhisperPipeline()).rejects.toThrow(/browser environment/i);
  });

  it("preloads whisper via injected loader when createClientWhisperRecorder starts", async () => {
    const mockModel = vi.fn();
    const mockLoader = vi.fn().mockResolvedValue({
      pipeline: vi.fn().mockResolvedValue(mockModel),
      env: { allowLocalModels: true, useBrowserCache: false },
    });
    setTransformersLoader(mockLoader);

    const stopTrack = vi.fn();
    const mockStream = {
      getTracks: () => [{ stop: stopTrack, label: "Mock Mic" }],
    } as unknown as MediaStream;

    class MockMediaRecorder {
      static isTypeSupported = vi.fn().mockReturnValue(true);
      state = "inactive";
      mimeType = "audio/webm;codecs=opus";
      ondataavailable: ((e: any) => void) | null = null;
      onstart: (() => void) | null = null;
      onstop: (() => void) | null = null;
      start = vi.fn(() => {
        this.state = "recording";
        this.onstart?.();
      });
      stop = vi.fn(() => {
        this.state = "inactive";
        this.onstop?.();
      });
    }

    (globalThis as any).window = {
      MediaRecorder: MockMediaRecorder,
    };
    (globalThis as any).MediaRecorder = MockMediaRecorder;
    Object.defineProperty(globalThis, "navigator", {
      value: {
        mediaDevices: {
          getUserMedia: vi.fn().mockResolvedValue(mockStream),
        },
      },
      configurable: true,
      writable: true,
    });

    const onModelLoading = vi.fn();
    const onModelReady = vi.fn();
    const recorder = createClientWhisperRecorder({
      onModelLoading,
      onModelReady,
    });

    expect(recorder).not.toBeNull();
    await recorder!.start();
    // Flush microtasks for background preload
    await new Promise((r) => setTimeout(r, 0));

    expect(mockLoader).toHaveBeenCalledTimes(1);
    expect(onModelLoading).toHaveBeenCalledTimes(1);
    expect(onModelReady).toHaveBeenCalledTimes(1);

    recorder!.abort();
    expect(stopTrack).toHaveBeenCalled();
  });
});
