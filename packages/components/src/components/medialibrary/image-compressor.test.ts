import { describe, it, expect } from "vitest";
import {
  getCompressionTierSizeKB,
  compressImageFile,
  stripPngMetadata,
  stripJpegMetadata,
  stripWebpMetadata,
} from "./image-compressor";

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.byteLength);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.byteLength, false);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  // Test-only placeholder CRC (metadata stripper preserves kept chunks verbatim)
  view.setUint32(8 + data.byteLength, 0x12345678, false);
  return chunk;
}

function concat(...arrays: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const len = arrays.reduce((sum, a) => sum + a.byteLength, 0);
  const out = new Uint8Array(new ArrayBuffer(len));
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.byteLength;
  }
  return out;
}

function makeJpegSegment(marker: number, payload: Uint8Array): Uint8Array {
  const seg = new Uint8Array(4 + payload.byteLength);
  seg[0] = 0xff;
  seg[1] = marker;
  const len = payload.byteLength + 2;
  seg[2] = (len >> 8) & 0xff;
  seg[3] = len & 0xff;
  seg.set(payload, 4);
  return seg;
}

function makeWebpChunk(fourCC: string, payload: Uint8Array): Uint8Array {
  const pad = payload.byteLength & 1;
  const chunk = new Uint8Array(8 + payload.byteLength + pad);
  for (let i = 0; i < 4; i++) chunk[i] = fourCC.charCodeAt(i);
  new DataView(chunk.buffer).setUint32(4, payload.byteLength, true);
  chunk.set(payload, 8);
  return chunk;
}

describe("Image Compressor (lossless-only)", () => {
  it("determines tier size ceilings aligned with storage limits", () => {
    expect(getCompressionTierSizeKB("guest")).toBe(1024);
    expect(getCompressionTierSizeKB("member")).toBe(5 * 1024);
    expect(getCompressionTierSizeKB("authenticated")).toBe(5 * 1024);
    expect(getCompressionTierSizeKB("pro")).toBe(10 * 1024);
    expect(getCompressionTierSizeKB("admin")).toBe(Infinity);
  });

  it("bypasses non-image files and returns original file", async () => {
    const pdfFile = new File(["pdf content"], "doc.pdf", { type: "application/pdf" });
    const result = await compressImageFile(pdfFile, "guest");
    expect(result).toBe(pdfFile);
  });

  it("bypasses admin uploads without compression", async () => {
    const largeImage = new File([new Uint8Array(2 * 1024 * 1024)], "photo.jpg", {
      type: "image/jpeg",
    });
    const result = await compressImageFile(largeImage, "admin");
    expect(result).toBe(largeImage);
  });

  it("bypasses .ico, .svg, and .gif files untouched", async () => {
    const icoFile = new File([new Uint8Array(64 * 1024)], "favicon.ico", {
      type: "image/x-icon",
    });
    const svgFile = new File(["<svg></svg>"], "logo.svg", {
      type: "image/svg+xml",
    });
    const gifFile = new File([new Uint8Array(64 * 1024)], "anim.gif", {
      type: "image/gif",
    });
    expect(await compressImageFile(icoFile, "guest")).toBe(icoFile);
    expect(await compressImageFile(svgFile, "guest")).toBe(svgFile);
    expect(await compressImageFile(gifFile, "guest")).toBe(gifFile);
  });

  it("losslessly strips tEXt and eXIf chunks from PNG while preserving IHDR, IDAT, and IEND", async () => {
    const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const ihdr = makePngChunk("IHDR", new Uint8Array(13).fill(1));
    const textChunk = makePngChunk("tEXt", new Uint8Array(200).fill(65));
    const exifChunk = makePngChunk("eXIf", new Uint8Array(120).fill(66));
    const idat = makePngChunk("IDAT", new Uint8Array([9, 8, 7, 6]));
    const iend = makePngChunk("IEND", new Uint8Array(0));
    const pngBytes = concat(sig, ihdr, textChunk, exifChunk, idat, iend);

    const stripped = stripPngMetadata(pngBytes);
    const expected = concat(sig, ihdr, idat, iend);
    expect(stripped).toEqual(expected);

    const file = new File([pngBytes], "logo.png", { type: "image/png" });
    const result = await compressImageFile(file, "guest");
    expect(result.type).toBe("image/png");
    expect(result.name).toBe("logo.png");
    expect(result.size).toBe(expected.byteLength);
    expect(result.size).toBeLessThan(file.size);
  });

  it("returns original PNG unchanged when there is no metadata to strip", async () => {
    const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const ihdr = makePngChunk("IHDR", new Uint8Array(13).fill(1));
    const idat = makePngChunk("IDAT", new Uint8Array([1, 2, 3, 4]));
    const iend = makePngChunk("IEND", new Uint8Array(0));
    const pngBytes = concat(sig, ihdr, idat, iend);

    const file = new File([pngBytes], "clean.png", { type: "image/png" });
    const result = await compressImageFile(file, "guest");
    expect(result).toBe(file);
  });

  it("losslessly strips APP1 EXIF and COM segments from JPEG while keeping scan data verbatim", async () => {
    const soi = new Uint8Array([0xff, 0xd8]);
    const app0 = makeJpegSegment(0xe0, new Uint8Array([0x4a, 0x46, 0x49, 0x46, 0x00]));
    const app1 = makeJpegSegment(0xe1, new Uint8Array(300).fill(0xaa));
    const com = makeJpegSegment(0xfe, new Uint8Array(100).fill(0xbb));
    const sof = makeJpegSegment(0xc0, new Uint8Array([8, 0, 10, 0, 10, 1, 1, 0x11, 0]));
    const sosAndData = new Uint8Array([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x12, 0x34, 0xff, 0xd9]);
    const jpegBytes = concat(soi, app0, app1, com, sof, sosAndData);

    const stripped = stripJpegMetadata(jpegBytes);
    const expected = concat(soi, app0, sof, sosAndData);
    expect(stripped).toEqual(expected);

    const file = new File([jpegBytes], "photo.jpg", { type: "image/jpeg" });
    const result = await compressImageFile(file, "guest");
    expect(result.type).toBe("image/jpeg");
    expect(result.size).toBe(expected.byteLength);
    expect(result.size).toBeLessThan(file.size);
  });

  it("losslessly strips EXIF and XMP chunks from WebP, clears VP8X flags, and updates RIFF size", async () => {
    const vp8xPayload = new Uint8Array(10);
    vp8xPayload[0] = 0x08 | 0x04 | 0x10; // EXIF + XMP + alpha
    const vp8x = makeWebpChunk("VP8X", vp8xPayload);
    const vp8l = makeWebpChunk("VP8L", new Uint8Array([0x2f, 0x01, 0x02, 0x03]));
    const exif = makeWebpChunk("EXIF", new Uint8Array(121).fill(0x44)); // odd length tests padding
    const xmp = makeWebpChunk("XMP ", new Uint8Array(80).fill(0x55));

    const body = concat(vp8x, vp8l, exif, xmp);
    const header = new Uint8Array(12);
    header.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
    new DataView(header.buffer).setUint32(4, 4 + body.byteLength, true);
    header.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
    const webpBytes = concat(header, body);

    const stripped = stripWebpMetadata(webpBytes);
    const expectedSize = 12 + vp8x.byteLength + vp8l.byteLength;
    expect(stripped.byteLength).toBe(expectedSize);
    expect(new DataView(stripped.buffer, stripped.byteOffset, stripped.byteLength).getUint32(4, true)).toBe(
      expectedSize - 8
    );
    // EXIF (0x08) and XMP (0x04) cleared, alpha (0x10) preserved
    expect(stripped[12 + 8]).toBe(0x10);

    const file = new File([webpBytes], "sticker.webp", { type: "image/webp" });
    const result = await compressImageFile(file, "member");
    expect(result.type).toBe("image/webp");
    expect(result.size).toBe(expectedSize);
    expect(result.size).toBeLessThan(file.size);
  });
});
