import { NextResponse } from "next/server";
import { createClient, type PortfolioReviewRecord } from "@mono/database";
import type { RequestAuthContext } from "../security/guard";

export interface ReviewStats {
  average_rating: number;
  total_count: number;
  breakdown: Record<number, number>;
}

function isTestEnvironment(): boolean {
  return (
    typeof process !== "undefined" &&
    (process.env?.NODE_ENV === "test" || Boolean(process.env?.VITEST))
  );
}

/**
 * Computes average rating and per-star breakdown counts for a list of reviews.
 */
export function calculateReviewStats(
  reviews: ReadonlyArray<Pick<PortfolioReviewRecord, "rating">>
): ReviewStats {
  const total_count = reviews.length;
  const breakdown: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  if (total_count === 0) {
    return {
      average_rating: 0,
      total_count: 0,
      breakdown,
    };
  }

  let sum = 0;
  for (const review of reviews) {
    const rating = Number(review.rating) || 0;
    sum += rating;
    const clamped = Math.max(1, Math.min(5, Math.round(rating)));
    breakdown[clamped] = (breakdown[clamped] || 0) + 1;
  }

  return {
    average_rating: Number((sum / total_count).toFixed(1)),
    total_count,
    breakdown,
  };
}

function resolveReadClient(auth?: RequestAuthContext) {
  if (auth?.isAuthenticated && auth.supabaseClient) {
    return auth.supabaseClient;
  }
  if (isTestEnvironment()) {
    return auth?.supabaseClient ?? null;
  }
  return createClient();
}

function resolveReviewerProfile(user: NonNullable<RequestAuthContext["user"]>): {
  userName: string;
  userAvatar: string | null;
} {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const emailPrefix =
    typeof user.email === "string" && user.email.includes("@")
      ? user.email.split("@")[0]
      : undefined;

  const rawName = [
    meta.name,
    meta.full_name,
    meta.user_name,
    meta.preferred_username,
    emailPrefix,
  ].find((candidate) => typeof candidate === "string" && candidate.trim().length > 0);

  const userName = (typeof rawName === "string" ? rawName.trim() : "Visitor").slice(0, 120);

  const rawAvatar = [
    meta.avatar_url,
    meta.picture,
    meta.avatar,
    meta.photo_url,
  ].find((candidate) => typeof candidate === "string" && candidate.trim().length > 0);

  const userAvatar = typeof rawAvatar === "string" ? rawAvatar.trim() : null;

  return { userName, userAvatar };
}

function validateReviewInput(body: unknown):
  | { rating: number; comment: string }
  | { error: string } {
  const payload = body as { rating?: unknown; comment?: unknown } | null;
  const rating = Number(payload?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { error: "Rating must be an integer between 1 and 5" };
  }

  const comment = typeof payload?.comment === "string" ? payload.comment.trim() : "";
  if (comment.length === 0 || comment.length > 2000) {
    return { error: "Comment must be between 1 and 2000 characters" };
  }

  return { rating, comment };
}

function isAuthenticatedMember(auth?: RequestAuthContext): auth is RequestAuthContext & {
  user: NonNullable<RequestAuthContext["user"]>;
  supabaseClient: NonNullable<RequestAuthContext["supabaseClient"]>;
} {
  return Boolean(
    auth &&
      auth.isAuthenticated &&
      !auth.isAnonymous &&
      auth.user &&
      auth.supabaseClient
  );
}

export async function handleGetReviews(
  _req: Request,
  auth?: RequestAuthContext
): Promise<Response> {
  try {
    const supabase = resolveReadClient(auth);
    if (!supabase) {
      return NextResponse.json(
        { reviews: [], stats: calculateReviewStats([]) },
        {
          status: 200,
          headers: {
            "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
          },
        }
      );
    }

    const { data, error } = await (supabase.from("portfolio_reviews") as any)
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const reviews = Array.isArray(data) ? (data as PortfolioReviewRecord[]) : [];
    return NextResponse.json(
      {
        reviews,
        stats: calculateReviewStats(reviews),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load reviews" },
      { status: 500 }
    );
  }
}

export async function handleCreateReview(
  req: Request,
  auth: RequestAuthContext
): Promise<Response> {
  if (!isAuthenticatedMember(auth)) {
    return NextResponse.json(
      { error: "Sign in required to leave a review" },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const validated = validateReviewInput(body);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const { userName, userAvatar } = resolveReviewerProfile(auth.user);
    const { data, error } = await (auth.supabaseClient.from("portfolio_reviews") as any)
      .upsert(
        {
          user_id: auth.user.id,
          user_name: userName,
          user_avatar: userAvatar,
          rating: validated.rating,
          comment: validated.comment,
        },
        { onConflict: "user_id" }
      )
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to save review" },
        { status: 500 }
      );
    }

    return NextResponse.json({ review: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save review" },
      { status: 500 }
    );
  }
}

export async function handleUpdateReview(
  req: Request,
  auth: RequestAuthContext
): Promise<Response> {
  if (!isAuthenticatedMember(auth)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const rawId = (body as { id?: unknown } | null)?.id;
  const id = typeof rawId === "string" || typeof rawId === "number" ? String(rawId).trim() : "";
  if (!id) {
    return NextResponse.json({ error: "Review id is required" }, { status: 400 });
  }

  const validated = validateReviewInput(body);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const { data, error } = await (auth.supabaseClient.from("portfolio_reviews") as any)
      .update({
        rating: validated.rating,
        comment: validated.comment,
      })
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .select()
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        return NextResponse.json({ error: "Review not found" }, { status: 404 });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }

    return NextResponse.json({ review: data }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update review" },
      { status: 500 }
    );
  }
}

export async function handleDeleteReview(
  req: Request,
  auth: RequestAuthContext
): Promise<Response> {
  if (!isAuthenticatedMember(auth)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const id = new URL(req.url).searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "Missing review id" }, { status: 400 });
  }

  try {
    let query = (auth.supabaseClient.from("portfolio_reviews") as any)
      .delete()
      .eq("id", id);

    if (auth.role !== "admin") {
      query = query.eq("user_id", auth.user.id);
    }

    const { error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete review" },
      { status: 500 }
    );
  }
}
