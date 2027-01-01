import { afterEach, describe, expect, it, vi } from "vitest";
import {
  disposeLosslessEncoderWorker,
  encodeLosslessCanvas,
  ExportCancelledError,
  type ExportPhase,
} from "./lossless-encoder";
import type {
  LosslessEncodeRequest,
  LosslessEncodeResponse,
} from "./lossless-encoder.worker";

type MessageListener = (event: MessageEvent<LosslessEncodeResponse>) => void;
type ErrorListener = (event: ErrorEvent) => void;

class MockWorker {
  readonly posted: LosslessEncodeRequest[] = [];
  terminated = false;
  private messageListeners = new Set<MessageListener>();
  private errorListeners = new Set<ErrorListener>();
  private onPost: (req: LosslessEncodeRequest, worker: MockWorker) => void;

  constructor(onPost: (req: LosslessEncodeRequest, worker: MockWorker) => void) {
    this.onPost = onPost;
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
    if (type === "message") {
      this.messageListeners.add(listener as MessageListener);
    } else if (type === "error") {
      this.errorListeners.add(listener as ErrorListener);
    }
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
    if (type === "message") {
      this.messageListeners.delete(listener as MessageListener);
    } else if (type === "error") {
      this.errorListeners.delete(listener as ErrorListener);
    }
  }

  postMessage(data: LosslessEncodeRequest) {
    this.posted.push(data);
    this.onPost(data, this);
  }

  emitMessage(data: LosslessEncodeResponse) {
    const event = { data } as MessageEvent<LosslessEncodeResponse>;
    for (const listener of [...this.messageListeners]) {
      listener(event);
    }
  }

  emitError(message: string) {
    const event = { message } as ErrorEvent;
    for (const listener of [...this.errorListeners]) {
      listener(event);
    }
  }

  terminate() {
    this.terminated = true;
  }
}

function createMockCanvas(options?: {
  width?: number;
  height?: number;
  fallbackBlob?: Blob | null;
}) {
  const width = options?.width ?? 2;
  const height = options?.height ?? 2;
  const pixels = new Uint8ClampedArray(width * height * 4);
  pixels.fill(255);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = {
    getImageData: vi.fn(() => ({
      data: pixels,
      width,
      height,
      colorSpace: "srgb",
    })),
  };

  vi.spyOn(canvas, "getContext").mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D
  );

  const toBlobMock = vi.fn((cb: BlobCallback, _type?: string) => {
    void _type;
    const blob =
      options?.fallbackBlob === undefined
        ? new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" })
        : options.fallbackBlob;
    cb(blob);
  });
  Object.defineProperty(canvas, "toBlob", {
    configurable: true,
    value: toBlobMock,
  });

  return { canvas, ctx, toBlobMock };
}

describe("lossless-encoder", () => {
  afterEach(() => {
    disposeLosslessEncoderWorker();
    vi.restoreAllMocks();
  });

  it("encodes lossless PNG via worker and reports compressing phase", async () => {
    const { canvas, toBlobMock } = createMockCanvas({ width: 4, height: 3 });
    const phases: ExportPhase[] = [];
    let capturedWorker: MockWorker | null = null;

    const result = await encodeLosslessCanvas(canvas, "image/png", {
      onPhase: (p) => phases.push(p),
      createWorker: () => {
        capturedWorker = new MockWorker((req, w) => {
          queueMicrotask(() => {
            w.emitMessage({
              id: req.id,
              ok: true,
              buffer: new Uint8Array([1, 2, 3, 4]).buffer,
            });
          });
        });
        return capturedWorker as unknown as Worker;
      },
    });

    expect(phases).toEqual(["compressing"]);
    expect(result.usedFallback).toBe(false);
    expect(result.format).toBe("image/png");
    expect(result.blob.type).toBe("image/png");
    expect(result.blob.size).toBe(4);
    expect(capturedWorker!.posted[0].format).toBe("image/png");
    expect(capturedWorker!.posted[0].width).toBe(4);
    expect(capturedWorker!.posted[0].height).toBe(3);
    expect(capturedWorker!.posted[0].compressionLevel).toBe(6);
    expect(capturedWorker!.terminated).toBe(true);
    expect(toBlobMock).not.toHaveBeenCalled();
  });

  it("passes clamped compressionLevel to worker for lossless WebP", async () => {
    const { canvas } = createMockCanvas({ width: 8, height: 8 });
    let capturedWorker: MockWorker | null = null;

    const result = await encodeLosslessCanvas(canvas, "image/webp", {
      compressionLevel: 3,
      createWorker: () => {
        capturedWorker = new MockWorker((req, w) => {
          queueMicrotask(() => {
            w.emitMessage({
              id: req.id,
              ok: true,
              buffer: new Uint8Array([82, 73, 70, 70]).buffer,
            });
          });
        });
        return capturedWorker as unknown as Worker;
      },
    });

    expect(result.usedFallback).toBe(false);
    expect(result.format).toBe("image/webp");
    expect(result.blob.type).toBe("image/webp");
    expect(capturedWorker!.posted[0].format).toBe("image/webp");
    expect(capturedWorker!.posted[0].compressionLevel).toBe(3);

    let clampedWorker: MockWorker | null = null;
    await encodeLosslessCanvas(canvas, "image/png", {
      compressionLevel: 99,
      createWorker: () => {
        clampedWorker = new MockWorker((req, w) => {
          queueMicrotask(() => {
            w.emitMessage({
              id: req.id,
              ok: true,
              buffer: new Uint8Array([1, 2, 3]).buffer,
            });
          });
        });
        return clampedWorker as unknown as Worker;
      },
    });
    expect(clampedWorker!.posted[0].compressionLevel).toBe(6);
  });

  it("terminates worker and rejects with ExportCancelledError when aborted", async () => {
    const { canvas, toBlobMock } = createMockCanvas();
    const controller = new AbortController();
    let capturedWorker: MockWorker | null = null;

    const promise = encodeLosslessCanvas(canvas, "image/png", {
      signal: controller.signal,
      createWorker: () => {
        capturedWorker = new MockWorker(() => {
          // Never resolves on its own
        });
        return capturedWorker as unknown as Worker;
      },
    });

    controller.abort();

    await expect(promise).rejects.toBeInstanceOf(ExportCancelledError);
    expect(capturedWorker!.terminated).toBe(true);
    expect(toBlobMock).not.toHaveBeenCalled();
  });

  it("falls back safely to native lossless PNG if worker encoding fails for PNG or WebP", async () => {
    const { canvas, toBlobMock } = createMockCanvas();

    const pngFallback = await encodeLosslessCanvas(canvas, "image/png", {
      createWorker: () =>
        new MockWorker((req, w) => {
          queueMicrotask(() => {
            w.emitMessage({ id: req.id, ok: false, error: "WASM failed" });
          });
        }) as unknown as Worker,
    });

    expect(pngFallback.usedFallback).toBe(true);
    expect(pngFallback.format).toBe("image/png");
    expect(pngFallback.blob.type).toBe("image/png");

    const webpFallback = await encodeLosslessCanvas(canvas, "image/webp", {
      createWorker: () =>
        new MockWorker((_req, w) => {
          queueMicrotask(() => w.emitError("Worker crashed"));
        }) as unknown as Worker,
    });

    expect(webpFallback.usedFallback).toBe(true);
    expect(webpFallback.format).toBe("image/png");
    expect(webpFallback.blob.type).toBe("image/png");
    expect(toBlobMock).toHaveBeenCalledTimes(2);
    expect(toBlobMock.mock.calls[0][1]).toBe("image/png");
    expect(toBlobMock.mock.calls[1][1]).toBe("image/png");
  });
});
