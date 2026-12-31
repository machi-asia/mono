export type UserRoleTier = "guest" | "member" | "pro" | "admin" | "authenticated";

export interface ImageCompressionOptions {
  maxSizeKB?: number;
  maxWidthOrHeight?: number;
  initialQuality?: number;
  /** Strictly lossless compression only (never downscales or uses lossy re-encoding). */
  mode?: "lossless";
}

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const PNG_STRIP_CHUNKS = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME", "pHYs"]);
const JPEG_STRIP_MARKERS = new Set([0xe1, 0xec, 0xed, 0xfe]); // APP1 (EXIF/XMP), APP12, APP13 (IPTC), COM
const WEBP_STRIP_CHUNKS = new Set(["EXIF", "XMP "]);

/**
 * Determines per-file image size ceiling by user tier (aligned with storage limits).
 * Compression is strictly lossless for all non-admin tiers:
 * - "guest": 1 MB (1024 KB)
 * - "member" / "authenticated": 5 MB (5120 KB)
 * - "pro": 10 MB (10240 KB)
 * - "admin": skip compression (Infinity)
 */
export function getCompressionTierSizeKB(tier: UserRoleTier): number {
  switch (tier) {
    case "guest":
      return 1024;
    case "pro":
      return 10 * 1024;
    case "admin":
      return Infinity;
    case "member":
    case "authenticated":
    default:
      return 5 * 1024;
  }
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const part of parts) {
    total += part.byteLength;
  }
  const result = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.byteLength;
  }
  return result;
}

function isPngSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength < PNG_SIGNATURE.byteLength) return false;
  for (let i = 0; i < PNG_SIGNATURE.byteLength; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

/**
 * Losslessly strips non-visual metadata chunks from a PNG file (`tEXt`, `zTXt`,
 * `iTXt`, `eXIf`, `tIME`, `pHYs`) while preserving all pixel, palette, alpha,
 * color-profile (`iCCP`/`sRGB`/`gAMA`/`cHRM`), and animation (`acTL`/`fcTL`/`fdAT`) chunks.
 */
export function stripPngMetadata(bytes: Uint8Array): Uint8Array {
  if (!isPngSignature(bytes)) return bytes;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8;
  let stripped = false;
  let sawIend = false;

  while (offset + 12 <= bytes.byteLength) {
    const length = view.getUint32(offset, false);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > bytes.byteLength) return bytes;

    const type = readAscii(bytes, offset + 4, 4);
    if (PNG_STRIP_CHUNKS.has(type)) {
      stripped = true;
    } else {
      kept.push(bytes.subarray(offset, chunkEnd));
      if (type === "IEND") {
        sawIend = true;
        offset = chunkEnd;
        break;
      }
    }
    offset = chunkEnd;
  }

  if (!stripped || !sawIend || offset !== bytes.byteLength) {
    return bytes;
  }
  return concatBytes(kept);
}

function pngHasChunk(bytes: Uint8Array, targetTypes: Set<string>): boolean {
  if (!isPngSignature(bytes)) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  while (offset + 12 <= bytes.byteLength) {
    const length = view.getUint32(offset, false);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > bytes.byteLength) return false;
    const type = readAscii(bytes, offset + 4, 4);
    if (targetTypes.has(type)) return true;
    if (type === "IEND") break;
    offset = chunkEnd;
  }
  return false;
}

/**
 * Losslessly strips metadata segments from a JPEG file (`APP1` EXIF/XMP, `APP12`,
 * `APP13` IPTC, `COM`) while copying all image tables, ICC (`APP2`), Adobe (`APP14`),
 * and entropy-coded scan data (`SOS`..`EOI`) byte-for-byte without re-encoding.
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.byteLength < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return bytes;
  }

  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;
  let stripped = false;
  let sawScan = false;

  while (offset < bytes.byteLength) {
    if (bytes[offset] !== 0xff) return bytes;
    const markerStart = offset;
    while (offset < bytes.byteLength && bytes[offset] === 0xff) {
      offset++;
    }
    if (offset >= bytes.byteLength) return bytes;

    const marker = bytes[offset++];

    // EOI or SOS: copy the remainder of the image stream verbatim
    if (marker === 0xda || marker === 0xd9) {
      kept.push(bytes.subarray(markerStart));
      sawScan = true;
      break;
    }

    // Standalone markers without length fields (TEM, RST0-RST7, SOI)
    if (marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
      kept.push(bytes.subarray(markerStart, offset));
      continue;
    }

    if (offset + 2 > bytes.byteLength) return bytes;
    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segLen < 2) return bytes;
    const segEnd = offset + segLen;
    if (segEnd > bytes.byteLength) return bytes;

    if (JPEG_STRIP_MARKERS.has(marker)) {
      stripped = true;
    } else {
      kept.push(bytes.subarray(markerStart, segEnd));
    }
    offset = segEnd;
  }

  if (!stripped || !sawScan) {
    return bytes;
  }
  return concatBytes(kept);
}

/**
 * Losslessly strips `EXIF` and `XMP ` chunks from a WebP RIFF container,
 * clears the corresponding `VP8X` feature flag bits, and updates the RIFF size header.
 * Never re-encodes WebP pixels.
 */
export function stripWebpMetadata(bytes: Uint8Array): Uint8Array {
  if (
    bytes.byteLength < 12 ||
    readAscii(bytes, 0, 4) !== "RIFF" ||
    readAscii(bytes, 8, 4) !== "WEBP"
  ) {
    return bytes;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.subarray(0, 12)];
  let offset = 12;
  let strippedExif = false;
  let strippedXmp = false;
  let vp8xIndex = -1;

  while (offset + 8 <= bytes.byteLength) {
    const fourCC = readAscii(bytes, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const paddedSize = chunkSize + (chunkSize & 1);
    const chunkEnd = offset + 8 + paddedSize;
    if (chunkEnd > bytes.byteLength) return bytes;

    if (WEBP_STRIP_CHUNKS.has(fourCC)) {
      if (fourCC === "EXIF") strippedExif = true;
      if (fourCC === "XMP ") strippedXmp = true;
    } else {
      const slice = bytes.subarray(offset, chunkEnd);
      if (fourCC === "VP8X" && chunkSize >= 10) {
        vp8xIndex = kept.length;
        kept.push(slice.slice());
      } else {
        kept.push(slice);
      }
    }
    offset = chunkEnd;
  }

  if ((!strippedExif && !strippedXmp) || offset !== bytes.byteLength) {
    return bytes;
  }

  if (vp8xIndex !== -1) {
    const vp8xChunk = kept[vp8xIndex];
    let flags = vp8xChunk[8];
    if (strippedExif) flags &= ~0x08;
    if (strippedXmp) flags &= ~0x04;
    vp8xChunk[8] = flags;
  }

  const result = concatBytes(kept);
  const outView = new DataView(result.buffer, result.byteOffset, result.byteLength);
  outView.setUint32(4, result.byteLength - 8, true);
  return result;
}

async function tryFullResLosslessPngEncode(file: File): Promise<Uint8Array | null> {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof Image === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return null;
  }

  // Probe canvas 2D support before loading the image (avoids hanging in JSDOM/headless stubs)
  const canvas = document.createElement("canvas");
  if (typeof canvas.toBlob !== "function") {
    return null;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return null;
  }

  return new Promise<Uint8Array | null>((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    let settled = false;

    const finish = (value: Uint8Array | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
      resolve(value);
    };

    const timer = setTimeout(() => finish(null), 2000);

    img.onload = () => {
      try {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        if (!width || !height) {
          finish(null);
          return;
        }

        canvas.width = width;
        canvas.height = height;
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(async (blob) => {
          if (!blob) {
            finish(null);
            return;
          }
          try {
            const buf = await blob.arrayBuffer();
            finish(new Uint8Array(buf));
          } catch {
            finish(null);
          }
        }, "image/png");
      } catch {
        finish(null);
      }
    };

    img.onerror = () => {
      finish(null);
    };

    img.src = objectUrl;
  });
}

function toArrayBufferBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  copy.set(bytes);
  return copy;
}

/**
 * Performs strictly lossless image compression in the browser:
 * - Zero downscaling (always keeps full original pixel dimensions).
 * - Zero lossy re-encoding (never converts images to JPEG or reduces quality).
 * - Strips only non-visual metadata chunks/segments for PNG, JPEG, and WebP.
 * - For non-animated PNGs without embedded ICC profiles, also tries full-resolution
 *   lossless PNG re-encoding and keeps whichever candidate is strictly smaller.
 * - For BMP, tries full-resolution lossless PNG encoding and switches extension only if smaller.
 * - Always guarantees `result.size <= file.size` (returns original `file` if no savings).
 */
export async function compressImageFile(
  file: File,
  tier: UserRoleTier = "member"
): Promise<File> {
  const maxKB = getCompressionTierSizeKB(tier);

  // Admin bypass: no compression
  if (!Number.isFinite(maxKB)) {
    return file;
  }

  const mime = (file.type || "").toLowerCase();
  const lowerName = file.name.toLowerCase();

  // Preserve non-images, vectors, animations, icons, and AVIF untouched
  if (
    !mime.startsWith("image/") ||
    mime.includes("svg") ||
    mime.includes("gif") ||
    mime.includes("icon") ||
    mime.includes("avif") ||
    lowerName.endsWith(".ico")
  ) {
    return file;
  }

  if (typeof file.arrayBuffer !== "function") {
    return file;
  }

  let originalBytes: Uint8Array;
  try {
    originalBytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return file;
  }

  // JPEG: lossless metadata strip only (never re-encode pixels)
  if (mime === "image/jpeg" || mime === "image/jpg") {
    const stripped = stripJpegMetadata(originalBytes);
    if (stripped.byteLength < originalBytes.byteLength) {
      return new File([toArrayBufferBytes(stripped)], file.name, {
        type: file.type,
        lastModified: file.lastModified,
      });
    }
    return file;
  }

  // WebP: lossless metadata strip only (never re-encode pixels)
  if (mime === "image/webp") {
    const stripped = stripWebpMetadata(originalBytes);
    if (stripped.byteLength < originalBytes.byteLength) {
      return new File([toArrayBufferBytes(stripped)], file.name, {
        type: file.type,
        lastModified: file.lastModified,
      });
    }
    return file;
  }

  // PNG: lossless metadata strip + optional full-res lossless PNG re-encode
  if (mime === "image/png") {
    let bestBytes: Uint8Array = originalBytes;
    const stripped = stripPngMetadata(originalBytes);
    if (stripped.byteLength < bestBytes.byteLength) {
      bestBytes = stripped;
    }

    const skipCanvasReencode = pngHasChunk(originalBytes, new Set(["acTL", "iCCP"]));
    if (!skipCanvasReencode) {
      const reencoded = await tryFullResLosslessPngEncode(file);
      if (reencoded && reencoded.byteLength < bestBytes.byteLength) {
        bestBytes = reencoded;
      }
    }

    if (bestBytes.byteLength < originalBytes.byteLength) {
      return new File([toArrayBufferBytes(bestBytes)], file.name, {
        type: "image/png",
        lastModified: file.lastModified,
      });
    }
    return file;
  }

  // BMP: lossless full-res conversion to PNG only when strictly smaller
  if (mime === "image/bmp" || lowerName.endsWith(".bmp")) {
    const pngBytes = await tryFullResLosslessPngEncode(file);
    if (pngBytes && pngBytes.byteLength < originalBytes.byteLength) {
      const pngName = lowerName.endsWith(".bmp")
        ? file.name.slice(0, -4) + ".png"
        : `${file.name}.png`;
      return new File([toArrayBufferBytes(pngBytes)], pngName, {
        type: "image/png",
        lastModified: file.lastModified,
      });
    }
    return file;
  }

  return file;
}
