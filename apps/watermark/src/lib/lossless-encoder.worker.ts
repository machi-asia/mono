/// <reference lib="webworker" />

import type { WebPModule } from "@jsquash/webp/codec/enc/webp_enc.js";
import { defaultOptions as webpDefaultOptions } from "@jsquash/webp/meta";

export interface LosslessEncodeRequest {
  id: number;
  format: "image/png" | "image/webp";
  width: number;
  height: number;
  rgbaBuffer: ArrayBuffer;
  origin: string;
  compressionLevel: number;
}

export type LosslessEncodeResponse =
  | { id: number; ok: true; buffer: ArrayBuffer }
  | { id: number; ok: false; error: string };

interface OxipngBindings {
  optimise_raw: (
    data: Uint8ClampedArray,
    width: number,
    height: number,
    level: number,
    interlace: boolean,
    optimizeAlpha: boolean
  ) => Uint8Array;
}

let oxipngPromise: Promise<OxipngBindings> | null = null;
let webpPromise: Promise<WebPModule> | null = null;

async function fetchWasmModule(url: string): Promise<WebAssembly.Module> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch WASM binary (${response.status}): ${url}`);
  }
  const bytes = await response.arrayBuffer();
  return WebAssembly.compile(bytes);
}

function getOxipng(origin: string): Promise<OxipngBindings> {
  if (!oxipngPromise) {
    oxipngPromise = (async () => {
      const wasmUrl = `${origin}/wasm/squoosh_oxipng_bg.wasm`;
      const [mod, wasmModule] = await Promise.all([
        import("@jsquash/oxipng/codec/pkg/squoosh_oxipng.js"),
        fetchWasmModule(wasmUrl),
      ]);
      await mod.default({ module_or_path: wasmModule });
      return { optimise_raw: mod.optimise_raw };
    })().catch((err) => {
      oxipngPromise = null;
      throw err;
    });
  }
  return oxipngPromise;
}

function getWebpEncoder(origin: string): Promise<WebPModule> {
  if (!webpPromise) {
    webpPromise = (async () => {
      const wasmUrl = `${origin}/wasm/webp_enc.wasm`;
      const [mod, wasmModule] = await Promise.all([
        import("@jsquash/webp/codec/enc/webp_enc.js"),
        fetchWasmModule(wasmUrl),
      ]);
      const factory = mod.default;
      return factory({
        noInitialRun: true,
        instantiateWasm(
          imports: WebAssembly.Imports,
          callback: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void
        ) {
          const instance = new WebAssembly.Instance(wasmModule, imports);
          callback(instance, wasmModule);
          return instance.exports;
        },
      });
    })().catch((err) => {
      webpPromise = null;
      throw err;
    });
  }
  return webpPromise;
}

const workerScope = self as unknown as DedicatedWorkerGlobalScope;

workerScope.addEventListener("message", async (event: MessageEvent<LosslessEncodeRequest>) => {
  const { id, format, width, height, rgbaBuffer, origin, compressionLevel } = event.data;

  try {
    const rgba = new Uint8ClampedArray(rgbaBuffer);
    const level = Math.min(6, Math.max(0, Math.round(Number.isFinite(compressionLevel) ? compressionLevel : 6)));
    let output: Uint8Array | null = null;

    if (format === "image/png") {
      const oxipng = await getOxipng(origin);
      // interlace=false & optimizeAlpha=false keep pixels bit-exact at every effort level (0..6).
      output = oxipng.optimise_raw(rgba, width, height, level, false, false);
    } else {
      const webp = await getWebpEncoder(origin);
      // lossless=1, exact=1 keep pixels bit-exact with exact RGB under transparency across effort levels 0..6.
      output = webp.encode(rgba, width, height, {
        ...webpDefaultOptions,
        lossless: 1,
        quality: Math.round((level / 6) * 100),
        method: level,
        exact: 1,
      });
    }

    if (!output) {
      throw new Error(`Lossless ${format} encoder returned no output.`);
    }

    // Always copy out of WASM linear memory before transferring ownership to main thread.
    const copied = output.slice();
    const response: LosslessEncodeResponse = { id, ok: true, buffer: copied.buffer };
    workerScope.postMessage(response, [copied.buffer]);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lossless encoding failed.";
    const response: LosslessEncodeResponse = { id, ok: false, error: message };
    workerScope.postMessage(response);
  }
});
