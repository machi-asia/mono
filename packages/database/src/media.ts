import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, MediaFileRecord, UserRole } from "./types";
import { ROLE_STORAGE_LIMIT_BYTES, ROLE_STORAGE_LIMIT_ITEMS } from "./usages";

export interface UserMediaStorageUsage {
  itemCount: number;
  totalBytes: number;
}

function formatCompactBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export interface ListUserMediaOptions {
  userId: string;
  type?: "image" | "pdf" | "docx" | "file" | "all";
  page?: number;
  pageSize?: number;
}

export interface ListUserMediaResult {
  items: MediaFileRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface UploadUserMediaOptions {
  file: File;
  userId: string;
  bucket?: string;
  role?: UserRole;
}

export function detectMediaType(file: File | { name: string; type?: string }): "image" | "pdf" | "docx" | "file" {
  const name = file.name.toLowerCase();
  const mime = (file.type || "").toLowerCase();

  if (mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/.test(name)) {
    return "image";
  }
  if (mime === "application/pdf" || name.endsWith(".pdf")) {
    return "pdf";
  }
  if (
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    mime === "application/msword" ||
    name.endsWith(".docx") ||
    name.endsWith(".doc")
  ) {
    return "docx";
  }
  return "file";
}

export async function listUserMedia(
  supabase: SupabaseClient<Database>,
  options: ListUserMediaOptions
): Promise<ListUserMediaResult> {
  const { userId, type = "all", page = 1, pageSize = 12 } = options;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  try {
    let query = supabase
      .from("media_files")
      .select("*", { count: "exact" })
      .eq("user_id", userId);

    if (type && type !== "all") {
      query = query.eq("type", type);
    }

    const { data, count, error } = await query
      .order("created_at", { ascending: false })
      .range(from, to);

    if (error) {
      throw error;
    }

    const total = count ?? (data ? data.length : 0);
    return {
      items: (data as MediaFileRecord[]) || [],
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  } catch (_err) {
    // Fallback directly to storage bucket listing if media_files table is not yet migrated
    const bucket = "media";
    const userFolder = `users/${userId}`;
    const { data: storageList, error: storageErr } = await supabase.storage
      .from(bucket)
      .list(userFolder, {
        limit: 100,
        sortBy: { column: "created_at", order: "desc" },
      });

    if (storageErr || !storageList) {
      return { items: [], total: 0, page: 1, pageSize, totalPages: 1 };
    }

    const allItems: MediaFileRecord[] = storageList
      .filter((item) => item.name !== ".emptyFolderPlaceholder")
      .map((item) => {
        const path = `${userFolder}/${item.name}`;
        const { data: publicUrlData } = supabase.storage.from(bucket).getPublicUrl(path);
        const inferredType = detectMediaType({ name: item.name, type: item.metadata?.mimetype });
        return {
          id: item.id || path,
          user_id: userId,
          name: item.name.replace(/^\d+-/, ""),
          path,
          url: publicUrlData.publicUrl,
          type: inferredType,
          mime_type: item.metadata?.mimetype || "application/octet-stream",
          size: item.metadata?.size || 0,
          created_at: item.created_at || new Date().toISOString(),
        };
      })
      .filter((item) => {
        if (!type || type === "all") return true;
        return item.type === type;
      });

    const total = allItems.length;
    const paginated = allItems.slice(from, from + pageSize);
    return {
      items: paginated,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }
}

/**
 * Returns the user's current stored media item count and total stored bytes
 * strictly from database records (`media_files`), falling back to listing the
 * user's isolated storage folder if the table is unavailable.
 * Each account (including anonymous guest accounts) has its own unique `userId`,
 * so quotas are strictly personal and unaffected by upload/download traffic.
 */
export async function getUserMediaStorageUsage(
  supabase: SupabaseClient<Database>,
  userId: string,
  bucket = "media"
): Promise<UserMediaStorageUsage> {
  try {
    const { data, error } = await supabase
      .from("media_files")
      .select("size")
      .eq("user_id", userId);

    if (error) {
      throw error;
    }

    const rows = Array.isArray(data) ? (data as Array<{ size?: number | null }>) : [];
    const totalBytes = rows.reduce((sum, row) => sum + Number(row?.size || 0), 0);
    return {
      itemCount: rows.length,
      totalBytes,
    };
  } catch {
    const userFolder = `users/${userId}`;
    const { data: storageList, error: storageErr } = await supabase.storage
      .from(bucket)
      .list(userFolder, { limit: 1000 });

    if (storageErr || !storageList) {
      return { itemCount: 0, totalBytes: 0 };
    }

    const items = storageList.filter((item) => item.name !== ".emptyFolderPlaceholder");
    const totalBytes = items.reduce(
      (sum, item) => sum + Number(item.metadata?.size || 0),
      0
    );
    return {
      itemCount: items.length,
      totalBytes,
    };
  }
}

export async function uploadUserMedia(
  supabase: SupabaseClient<Database>,
  options: UploadUserMediaOptions
): Promise<MediaFileRecord> {
  const { file, userId, bucket = "media", role = "member" } = options;

  // Read file bytes eagerly so browser uploads send a fixed-length binary POST
  // instead of streaming an OS-backed File via FormData.
  const uploadBody: Uint8Array | File =
    typeof file.arrayBuffer === "function"
      ? new Uint8Array(await file.arrayBuffer())
      : file;
  const byteSize = uploadBody instanceof Uint8Array ? uploadBody.byteLength : file.size || 0;

  // Enforce personal stored-item and stored-capacity quotas from the database
  // (never tracks incoming/outgoing traffic; deleting files immediately frees quota).
  if (role !== "admin") {
    const current = await getUserMediaStorageUsage(supabase, userId, bucket);
    const maxItems = ROLE_STORAGE_LIMIT_ITEMS[role] ?? ROLE_STORAGE_LIMIT_ITEMS.member;
    if (Number.isFinite(maxItems) && current.itemCount + 1 > maxItems) {
      throw new Error(
        `Storage quota exceeded (${current.itemCount}/${maxItems} stored items). Please delete old files or upgrade your tier.`
      );
    }

    const maxBytes = ROLE_STORAGE_LIMIT_BYTES[role] ?? ROLE_STORAGE_LIMIT_BYTES.member;
    if (Number.isFinite(maxBytes) && current.totalBytes + byteSize > maxBytes) {
      throw new Error(
        `Storage quota exceeded (${formatCompactBytes(current.totalBytes + byteSize)} / ${formatCompactBytes(maxBytes)} stored capacity). Please delete old files or upgrade your tier.`
      );
    }
  }

  const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storagePath = `users/${userId}/${Date.now()}-${sanitizedName}`;
  const mediaType = detectMediaType(file);

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(storagePath, uploadBody, {
      upsert: true,
      contentType: file.type || "application/octet-stream",
    });

  if (uploadError) {
    throw uploadError;
  }

  const { data: publicUrlData } = supabase.storage.from(bucket).getPublicUrl(storagePath);
  const publicUrl = publicUrlData.publicUrl;

  const record: Omit<MediaFileRecord, "id" | "created_at"> = {
    user_id: userId,
    name: file.name,
    path: storagePath,
    url: publicUrl,
    type: mediaType,
    mime_type: file.type || "application/octet-stream",
    size: byteSize,
  };

  try {
    const { data: dbData, error: dbError } = await supabase
      .from("media_files")
      .insert(record as never)
      .select()
      .single();

    if (!dbError && dbData) {
      return dbData as MediaFileRecord;
    }
  } catch (_err) {
    // If table doesn't exist, proceed with storage-derived record
  }

  return {
    id: storagePath,
    ...record,
    created_at: new Date().toISOString(),
  };
}

export async function deleteUserMedia(
  supabase: SupabaseClient<Database>,
  options: { id?: string; path: string; userId: string; bucket?: string }
): Promise<void> {
  const { id, path, userId, bucket = "media" } = options;

  // Verify ownership prefix
  if (!path.startsWith(`users/${userId}/`)) {
    throw new Error("Unauthorized delete: media path does not belong to user");
  }

  // Delete from storage
  await supabase.storage.from(bucket).remove([path]);

  // Delete from database if id provided or by path
  try {
    if (id) {
      await supabase.from("media_files").delete().eq("id", id).eq("user_id", userId);
    } else {
      await supabase.from("media_files").delete().eq("path", path).eq("user_id", userId);
    }
  } catch (_err) {
    // Ignore DB error if table not present
  }
}

export interface RenameUserMediaOptions {
  id?: string;
  path?: string;
  newName: string;
  userId: string;
}

export async function renameUserMedia(
  supabase: SupabaseClient<Database>,
  options: RenameUserMediaOptions
): Promise<MediaFileRecord | null> {
  const { id, path, newName, userId } = options;
  if (!newName || !newName.trim()) {
    throw new Error("New media name is required");
  }

  try {
    let query = supabase.from("media_files").update({ name: newName.trim() } as never).eq("user_id", userId);
    if (id) {
      query = query.eq("id", id);
    } else if (path) {
      query = query.eq("path", path);
    } else {
      throw new Error("Media ID or path required to rename");
    }

    const { data, error } = await query.select().single();
    if (error) {
      throw error;
    }
    return data as MediaFileRecord;
  } catch (_err) {
    return null;
  }
}
