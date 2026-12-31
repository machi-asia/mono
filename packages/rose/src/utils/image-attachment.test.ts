import { describe, expect, it } from "vitest";
import { prepareImageAttachment } from "./image-attachment";

describe("prepareImageAttachment", () => {
  it("converts a valid image File into a ChatImageAttachment", async () => {
    const file = new File(["fake-png-bytes"], "receipt.png", { type: "image/png" });
    const attachment = await prepareImageAttachment(file);
    expect(attachment.mimeType).toBe("image/png");
    expect(attachment.name).toBe("receipt.png");
    expect(attachment.dataUrl.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("rejects non-image files", async () => {
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    await expect(prepareImageAttachment(file)).rejects.toThrow(/Only image files/i);
  });
});
