import { describe, it, expect, vi, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { detectMediaType, uploadUserMedia } from "../media";
import type { Database } from "../types";
import { ROLE_STORAGE_LIMIT_BYTES } from "../usages";

function createMockSupabase(overrides?: { accessToken?: string }) {
  const upload = vi.fn().mockResolvedValue({ error: null });
  const getPublicUrl = vi.fn().mockReturnValue({
    data: { publicUrl: "https://bucket.supabase.co/storage/v1/object/public/media/test.png" },
  });
  const single = vi.fn().mockImplementation(async () => ({
    data: {
      id: "rec-1",
      user_id: "user-123",
      name: "watermark.png",
      path: "users/user-123/watermark.png",
      url: "https://bucket.supabase.co/storage/v1/object/public/media/test.png",
      type: "image",
      mime_type: "image/png",
      size: 1024,
      created_at: "2026-12-31T00:00:00.000Z",
    },
    error: null,
  }));
  const select = vi.fn().mockReturnValue({ single });
  const insert = vi.fn().mockReturnValue({ select });
  const from = vi.fn().mockReturnValue({ insert });
  const getSession = vi.fn().mockResolvedValue({
    data: {
      session: overrides?.accessToken ? { access_token: overrides.accessToken } : null,
    },
  });

  const supabase = {
    auth: { getSession },
    storage: {
      from: vi.fn().mockReturnValue({ upload, getPublicUrl }),
    },
    from,
  } as unknown as SupabaseClient<Database>;

  return { supabase, upload, getPublicUrl, insert, from, getSession };
}

describe("database media module", () => {
  const originalWindow = (globalThis as Record<string, unknown>).window;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__FORCE_BROWSER_SECURITY_GUARD;
    if (originalWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = originalWindow;
    }
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("correctly identifies image MIME types and extensions", () => {
    expect(detectMediaType({ name: "avatar.jpg", type: "image/jpeg" })).toBe("image");
    expect(detectMediaType({ name: "banner.png", type: "image/png" })).toBe("image");
    expect(detectMediaType({ name: "icon.webp", type: "image/webp" })).toBe("image");
    expect(detectMediaType({ name: "animation.gif", type: "image/gif" })).toBe("image");
  });

  it("correctly identifies PDF files", () => {
    expect(detectMediaType({ name: "document.pdf", type: "application/pdf" })).toBe("pdf");
    expect(detectMediaType({ name: "manual.pdf" })).toBe("pdf");
  });

  it("correctly identifies Word document files", () => {
    expect(
      detectMediaType({
        name: "document.docx",
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
    ).toBe("docx");
    expect(detectMediaType({ name: "old.doc", type: "application/msword" })).toBe("docx");
  });

  it("defaults to generic file type for other formats", () => {
    expect(detectMediaType({ name: "archive.zip", type: "application/zip" })).toBe("file");
    expect(detectMediaType({ name: "binary.bin", type: "application/octet-stream" })).toBe("file");
  });

  it("checks storage quota via /usage/track API in browser without triggering server-only Security Violation", async () => {
    (globalThis as Record<string, unknown>).window = { location: { hostname: "watermark.machi.asia" } };
    (globalThis as Record<string, unknown>).__FORCE_BROWSER_SECURITY_GUARD = true;

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, allowed: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    globalThis.fetch = fetchMock;

    const { supabase, upload, insert } = createMockSupabase({ accessToken: "tok_browser_123" });
    const file = new File([new Uint8Array(1024)], "watermark.png", { type: "image/png" });

    const rec = await uploadUserMedia(supabase, {
      file,
      userId: "user-123",
      role: "member",
    });

    expect(rec.id).toBe("rec-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/usage\/track$/);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok_browser_123");
    expect(JSON.parse(init.body as string)).toEqual({
      metric: "storage_bytes",
      app: "media",
      amount: 1024,
    });
    expect(upload).toHaveBeenCalledTimes(1);
    const [, uploadBody, uploadOpts] = upload.mock.calls[0] as [
      string,
      unknown,
      { upsert?: boolean; contentType?: string },
    ];
    expect(uploadBody).toBeInstanceOf(Uint8Array);
    expect((uploadBody as Uint8Array).byteLength).toBe(1024);
    expect(uploadOpts).toEqual({
      upsert: true,
      contentType: "image/png",
    });
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it("rejects browser upload when /usage/track returns 429 quota exceeded", async () => {
    (globalThis as Record<string, unknown>).window = { location: { hostname: "watermark.machi.asia" } };
    (globalThis as Record<string, unknown>).__FORCE_BROWSER_SECURITY_GUARD = true;

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          allowed: false,
          usage: { exceededType: "monthly" },
        }),
        { status: 429, headers: { "Content-Type": "application/json" } }
      )
    );

    const { supabase, upload } = createMockSupabase({ accessToken: "tok_browser_123" });
    const file = new File([new Uint8Array(2048)], "large.png", { type: "image/png" });

    await expect(
      uploadUserMedia(supabase, {
        file,
        userId: "user-123",
        role: "member",
      })
    ).rejects.toThrow(/Storage quota exceeded/);

    expect(upload).not.toHaveBeenCalled();
  });

  it("falls back to role storage limit check when /usage/track is unreachable in browser", async () => {
    (globalThis as Record<string, unknown>).window = { location: { hostname: "localhost" } };
    (globalThis as Record<string, unknown>).__FORCE_BROWSER_SECURITY_GUARD = true;

    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));

    const { supabase, upload } = createMockSupabase();
    const okFile = new File([new Uint8Array(512)], "small.png", { type: "image/png" });
    await expect(
      uploadUserMedia(supabase, { file: okFile, userId: "user-123", role: "member" })
    ).resolves.toMatchObject({ id: "rec-1" });
    expect(upload).toHaveBeenCalledTimes(1);

    const oversized = {
      name: "huge.png",
      type: "image/png",
      size: ROLE_STORAGE_LIMIT_BYTES.member + 1,
    } as File;
    await expect(
      uploadUserMedia(supabase, { file: oversized, userId: "user-123", role: "member" })
    ).rejects.toThrow(/Storage quota exceeded/);
    expect(upload).toHaveBeenCalledTimes(1);
  });
});
