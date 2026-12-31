import { describe, expect, it } from "vitest";
import { crc32, createStoreZip } from "./zip";

describe("pure-TS Store ZIP builder", () => {
  it("computes standard IEEE 802.3 CRC-32 checksum", () => {
    const encoder = new TextEncoder();
    expect(crc32(encoder.encode("123456789")).toString(16)).toBe("cbf43926");
  });

  it("creates a valid ZIP blob with local headers, deduplicated names, and EOCD", async () => {
    const encoder = new TextEncoder();
    const zip = createStoreZip([
      { name: "photo.jpg", data: encoder.encode("abc") },
      { name: "photo.jpg", data: encoder.encode("defg") },
    ]);

    expect(zip.type).toBe("application/zip");
    const bytes = new Uint8Array(await zip.arrayBuffer());
    const view = new DataView(bytes.buffer);
    // Starts with PK\x03\x04 local file header signature
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    // Ends with PK\x05\x06 EOCD signature containing 2 entries
    const eocdOffset = bytes.length - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2);

    const decoded = new TextDecoder().decode(bytes);
    expect(decoded).toContain("photo.jpg");
    expect(decoded).toContain("photo-2.jpg");
  });
});
