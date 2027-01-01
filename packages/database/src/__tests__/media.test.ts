import { describe, it, expect, vi, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { detectMediaType, getUserMediaStorageUsage, uploadUserMedia } from "../media";
import type { Database } from "../types";
import { ROLE_STORAGE_LIMIT_BYTES } from "../usages";

interface MockDbState {
  rowsByUser: Record<string, Array<{ size: number }>>;
  selectError?: Error | null;
  storageListByFolder?: Record<string, Array<{ name: string; metadata?: { size?: number } }>>;
  uploadError?: Error | null;
}

function createMockSupabase(state: MockDbState = { rowsByUser: {} }) {
  const upload = vi.fn().mockImplementation(async () => ({
    error: state.uploadError ?? null,
  }));
  const getPublicUrl = vi.fn().mockReturnValue({
    data: { publicUrl: "https://bucket.supabase.co/storage/v1/object/public/media/test.png" },
  });
  const list = vi.fn().mockImplementation(async (folder: string) => ({
    data: state.storageListByFolder?.[folder] ?? [],
    error: null,
  }));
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
  const insertSelect = vi.fn().mockReturnValue({ single });
  const insert = vi.fn().mockReturnValue({ select: insertSelect });
  const eq = vi.fn().mockImplementation(async (_col: string, userId: string) => {
    if (state.selectError) {
      return { data: null, error: state.selectError };
    }
    return { data: state.rowsByUser[userId] ?? [], error: null };
  });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select, insert });

  const supabase = {
    storage: {
      from: vi.fn().mockReturnValue({ upload, getPublicUrl, list }),
    },
    from,
  } as unknown as SupabaseClient<Database>;

  return { supabase, upload, getPublicUrl, list, insert, from, eq };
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

  it("counts stored items and total bytes per user_id in getUserMediaStorageUsage", async () => {
    const { supabase, eq } = createMockSupabase({
      rowsByUser: {
        "guest-1": [{ size: 1000 }, { size: 2500 }],
        "guest-2": [{ size: 999 }],
      },
    });

    await expect(getUserMediaStorageUsage(supabase, "guest-1")).resolves.toEqual({
      itemCount: 2,
      totalBytes: 3500,
    });
    expect(eq).toHaveBeenCalledWith("user_id", "guest-1");

    await expect(getUserMediaStorageUsage(supabase, "guest-2")).resolves.toEqual({
      itemCount: 1,
      totalBytes: 999,
    });
  });

  it("falls back to storage folder listing when media_files query fails", async () => {
    const { supabase, list } = createMockSupabase({
      rowsByUser: {},
      selectError: new Error("relation does not exist"),
      storageListByFolder: {
        "users/guest-1": [
          { name: ".emptyFolderPlaceholder", metadata: { size: 0 } },
          { name: "123-logo.png", metadata: { size: 4096 } },
          { name: "456-sig.png", metadata: { size: 2048 } },
        ],
      },
    });

    await expect(getUserMediaStorageUsage(supabase, "guest-1")).resolves.toEqual({
      itemCount: 2,
      totalBytes: 6144,
    });
    expect(list).toHaveBeenCalledWith("users/guest-1", { limit: 1000 });
  });

  it("uploads binary Uint8Array in browser without calling traffic tracking APIs or server-only guards", async () => {
    (globalThis as Record<string, unknown>).window = { location: { hostname: "watermark.machi.asia" } };
    (globalThis as Record<string, unknown>).__FORCE_BROWSER_SECURITY_GUARD = true;

    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;

    const { supabase, upload, insert } = createMockSupabase({ rowsByUser: { "user-123": [] } });
    const file = new File([new Uint8Array(1024)], "watermark.png", { type: "image/png" });

    const rec = await uploadUserMedia(supabase, {
      file,
      userId: "user-123",
      role: "member",
    });

    expect(rec.id).toBe("rec-1");
    expect(fetchMock).not.toHaveBeenCalled();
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

  it("allows more than 5 small files when under byte limit and isolates guest byte quotas per account", async () => {
    const manySmallRows = Array.from({ length: 10 }, () => ({ size: 1024 }));
    const { supabase, upload } = createMockSupabase({
      rowsByUser: {
        "guest-1": manySmallRows,
        "guest-2": [{ size: ROLE_STORAGE_LIMIT_BYTES.guest - 100 }],
      },
    });
    const file = new File([new Uint8Array(1024)], "logo.png", { type: "image/png" });

    // guest-1 has 10 small files totaling 10 KB (well under 1 MB limit) -> allowed
    await expect(
      uploadUserMedia(supabase, { file, userId: "guest-1", role: "guest" })
    ).resolves.toMatchObject({ id: "rec-1" });
    expect(upload).toHaveBeenCalledTimes(1);

    // guest-2 is near 1 MB limit -> blocked without affecting guest-1
    await expect(
      uploadUserMedia(supabase, { file, userId: "guest-2", role: "guest" })
    ).rejects.toThrow(/stored capacity/i);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("blocks upload when stored byte capacity would be exceeded without mentioning daily/monthly traffic", async () => {
    const { supabase, upload } = createMockSupabase({
      rowsByUser: {
        "guest-1": [{ size: ROLE_STORAGE_LIMIT_BYTES.guest - 100 }],
      },
    });
    const file = new File([new Uint8Array(256)], "logo.png", { type: "image/png" });

    await expect(
      uploadUserMedia(supabase, { file, userId: "guest-1", role: "guest" })
    ).rejects.toThrow(/stored capacity/i);
    await expect(
      uploadUserMedia(supabase, { file, userId: "guest-1", role: "guest" })
    ).rejects.not.toThrow(/daily|monthly|traffic/i);
    expect(upload).not.toHaveBeenCalled();
  });

  it("does not insert a database record or consume quota when storage upload fails", async () => {
    const { supabase, insert } = createMockSupabase({
      rowsByUser: { "guest-1": [] },
      uploadError: new Error("network failure"),
    });
    const file = new File([new Uint8Array(512)], "logo.png", { type: "image/png" });

    await expect(
      uploadUserMedia(supabase, { file, userId: "guest-1", role: "guest" })
    ).rejects.toThrow("network failure");
    expect(insert).not.toHaveBeenCalled();
  });
});
