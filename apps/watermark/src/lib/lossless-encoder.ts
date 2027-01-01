import type { OutputFormat } from "./types";
import { clampCompressionLevel, MAX_COMPRESSION_LEVEL } from "./compression-estimator";
import type {
  LosslessEncodeRequest,
  LosslessEncodeResponse,
} from "./lossless-encoder.worker";

export type ExportPhase = "rendering" | "compressing";

export class ExportCancelledError extends Error {
  constructor(message = "Export cancelled.") {
    super(message);
    this.name = "ExportCancelledError";
  }
}

export interface LosslessEncodeResult {
  blob: Blob;
  format: OutputFormat;
  usedFallback: boolean;
}

export interface LosslessEncodeOptions {
  signal?: AbortSignal;
  onPhase?: (phase: ExportPhase) => void;
  createWorker?: () => Worker;
  compressionLevel?: number;
}

let cachedWorker: Worker | null = null;
let requestSeq = 1;

function defaultCreateWorker(): Worker {
  return new Worker(new URL("./lossless-encoder.worker.ts", import.meta.url), {
    type: "module",
  });
}

export function disposeLosslessEncoderWorker(): void {
  if (cachedWorker) {
    cachedWorker.terminate();
    cachedWorker = null;
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new ExportCancelledError();
  }
}

function canvasToNativeLosslessPng(
  canvas: HTMLCanvasElement,
  signal?: AbortSignal
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    throwIfAborted(signal);
    canvas.toBlob((blob) => {
      if (signal?.aborted) {
        reject(new ExportCancelledError());
        return;
      }
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Could not export watermarked photo."));
      }
    }, "image/png");
  });
}

function encodeInWorker(
  imageData: ImageData,
  format: OutputFormat,
  options?: LosslessEncodeOptions
): Promise<Blob> {
  const signal = options?.signal;
  throwIfAborted(signal);

  const factory = options?.createWorker ?? defaultCreateWorker;
  let worker: Worker;
  if (options?.createWorker) {
    // Custom worker factory (e.g., tests) gets its own lifecycle so cachedWorker isn't polluted.
    worker = factory();
  } else {
    if (!cachedWorker) {
      cachedWorker = factory();
    }
    worker = cachedWorker;
  }

  const id = requestSeq++;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const copy = new Uint8ClampedArray(imageData.data);

  return new Promise<Blob>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      worker.removeEventListener("message", handleMessage);
      worker.removeEventListener("error", handleError);
      signal?.removeEventListener("abort", handleAbort);
      if (options?.createWorker && !settled) {
        worker.terminate();
      }
    };

    const failAndTerminate = (err: Error) => {
      if (settled) return;
      settled = true;
      worker.removeEventListener("message", handleMessage);
      worker.removeEventListener("error", handleError);
      signal?.removeEventListener("abort", handleAbort);
      worker.terminate();
      if (cachedWorker === worker) {
        cachedWorker = null;
      }
      reject(err);
    };

    const handleAbort = () => {
      failAndTerminate(new ExportCancelledError());
    };

    const handleError = (event: ErrorEvent) => {
      failAndTerminate(new Error(event.message || "Lossless encoder worker failed."));
    };

    const handleMessage = (event: MessageEvent<LosslessEncodeResponse>) => {
      const msg = event.data;
      if (!msg || msg.id !== id || settled) return;
      settled = true;
      cleanup();
      if (options?.createWorker) {
        worker.terminate();
      }
      if (msg.ok) {
        resolve(new Blob([msg.buffer], { type: format }));
      } else {
        reject(new Error(msg.error || "Lossless encoding failed."));
      }
    };

    worker.addEventListener("message", handleMessage);
    worker.addEventListener("error", handleError);
    signal?.addEventListener("abort", handleAbort, { once: true });

    const request: LosslessEncodeRequest = {
      id,
      format,
      width: imageData.width,
      height: imageData.height,
      rgbaBuffer: copy.buffer,
      origin,
      compressionLevel: clampCompressionLevel(
        options?.compressionLevel ?? MAX_COMPRESSION_LEVEL
      ),
    };

    try {
      worker.postMessage(request, [copy.buffer]);
    } catch (err) {
      failAndTerminate(
        err instanceof Error ? err : new Error("Could not post image to encoder worker.")
      );
    }
  });
}

export async function encodeLosslessCanvas(
  canvas: HTMLCanvasElement,
  format: OutputFormat,
  options?: LosslessEncodeOptions
): Promise<LosslessEncodeResult> {
  const signal = options?.signal;
  throwIfAborted(signal);
  options?.onPhase?.("compressing");

  let imageData: ImageData | null = null;
  try {
    const ctx = canvas.getContext("2d");
    if (ctx && typeof ctx.getImageData === "function") {
      imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
  } catch {
    imageData = null;
  }

  const canUseWorker =
    imageData !== null &&
    (typeof options?.createWorker === "function" || typeof Worker !== "undefined");

  if (canUseWorker && imageData) {
    try {
      const blob = await encodeInWorker(imageData, format, options);
      return { blob, format, usedFallback: false };
    } catch (err) {
      if (err instanceof ExportCancelledError || signal?.aborted) {
        throw new ExportCancelledError();
      }
      // Fall through to safe native lossless PNG fallback if Worker/WASM fails.
    }
  }

  const fallbackBlob = await canvasToNativeLosslessPng(canvas, signal);
  return { blob: fallbackBlob, format: "image/png", usedFallback: true };
}
