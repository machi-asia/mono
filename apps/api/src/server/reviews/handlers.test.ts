import { describe, expect, it, vi } from "vitest";
import type { RequestAuthContext } from "../security/guard";
import {
  calculateReviewStats,
  handleCreateReview,
  handleDeleteReview,
  handleGetReviews,
  handleUpdateReview,
} from "./handlers";

function makeGuestAuth(supabaseClient?: any): RequestAuthContext {
  return {
    userId: "ip:127.0.0.1",
    role: "guest",
    roles: ["guest"],
    isAuthenticated: false,
    isAnonymous: true,
    user: null,
    supabaseClient,
  };
}

function makeMemberAuth(supabaseClient: any, role: "member" | "admin" = "member"): RequestAuthContext {
  return {
    userId: "user-123",
    role,
    roles: [role],
    isAuthenticated: true,
    isAnonymous: false,
    user: {
      id: "user-123",
      email: "jane@example.com",
      user_metadata: {
        full_name: "Jane Doe",
        avatar_url: "https://example.com/avatar.png",
      },
      is_anonymous: false,
    },
    supabaseClient,
  };
}

describe("Portfolio Reviews API handlers", () => {
  it("computes empty and populated review statistics accurately", () => {
    expect(calculateReviewStats([])).toEqual({
      average_rating: 0,
      total_count: 0,
      breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    });

    expect(
      calculateReviewStats([{ rating: 5 }, { rating: 4 }, { rating: 5 }])
    ).toEqual({
      average_rating: 4.7,
      total_count: 3,
      breakdown: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 2 },
    });
  });

  it("returns empty default list when test runtime has no Supabase client and returns queried reviews when available", async () => {
    const emptyRes = await handleGetReviews(
      new Request("http://localhost:3005/api/reviews"),
      makeGuestAuth()
    );
    expect(emptyRes.status).toBe(200);
    expect(await emptyRes.json()).toEqual({
      reviews: [],
      stats: {
        average_rating: 0,
        total_count: 0,
        breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      },
    });

    const rows = [
      {
        id: "rev-1",
        user_id: "user-1",
        user_name: "Sarah",
        user_avatar: null,
        rating: 5,
        comment: "Great work!",
        created_at: "2026-07-31T18:45:00Z",
        updated_at: "2026-07-31T18:45:00Z",
      },
    ];
    const order = vi.fn().mockResolvedValue({ data: rows, error: null });
    const select = vi.fn().mockReturnValue({ order });
    const mockClient = { from: vi.fn().mockReturnValue({ select }) };

    const populatedRes = await handleGetReviews(
      new Request("http://localhost:3005/api/reviews"),
      makeGuestAuth(mockClient)
    );
    expect(populatedRes.status).toBe(200);
    expect(await populatedRes.json()).toEqual({
      reviews: rows,
      stats: {
        average_rating: 5,
        total_count: 1,
        breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 },
      },
    });
  });

  it("handles POST review validation, auth guard, and authenticated upsert", async () => {
    const guestRes = await handleCreateReview(
      new Request("http://localhost:3005/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 5, comment: "Nice!" }),
      }),
      makeGuestAuth()
    );
    expect(guestRes.status).toBe(401);

    const invalidRatingRes = await handleCreateReview(
      new Request("http://localhost:3005/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 6, comment: "Out of bounds" }),
      }),
      makeMemberAuth({})
    );
    expect(invalidRatingRes.status).toBe(400);

    const emptyCommentRes = await handleCreateReview(
      new Request("http://localhost:3005/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 5, comment: "   " }),
      }),
      makeMemberAuth({})
    );
    expect(emptyCommentRes.status).toBe(400);

    const saved = {
      id: "rev-1",
      user_id: "user-123",
      user_name: "Jane Doe",
      user_avatar: "https://example.com/avatar.png",
      rating: 5,
      comment: "Impressive engineering!",
      created_at: "2026-11-30T12:00:00Z",
      updated_at: "2026-11-30T12:00:00Z",
    };
    const single = vi.fn().mockResolvedValue({ data: saved, error: null });
    const select = vi.fn().mockReturnValue({ single });
    const upsert = vi.fn().mockReturnValue({ select });
    const mockClient = { from: vi.fn().mockReturnValue({ upsert }) };

    const createdRes = await handleCreateReview(
      new Request("http://localhost:3005/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 5, comment: "  Impressive engineering!  " }),
      }),
      makeMemberAuth(mockClient)
    );
    expect(createdRes.status).toBe(201);
    expect(await createdRes.json()).toEqual({ review: saved });
    expect(upsert).toHaveBeenCalledWith(
      {
        user_id: "user-123",
        user_name: "Jane Doe",
        user_avatar: "https://example.com/avatar.png",
        rating: 5,
        comment: "Impressive engineering!",
      },
      { onConflict: "user_id" }
    );
  });

  it("handles PATCH review validation, auth guard, and owner update", async () => {
    const guestRes = await handleUpdateReview(
      new Request("http://localhost:3005/api/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "rev-1", rating: 4, comment: "Updated" }),
      }),
      makeGuestAuth()
    );
    expect(guestRes.status).toBe(401);

    const missingIdRes = await handleUpdateReview(
      new Request("http://localhost:3005/api/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: 4, comment: "Updated" }),
      }),
      makeMemberAuth({})
    );
    expect(missingIdRes.status).toBe(400);

    const updatedRow = {
      id: "rev-1",
      user_id: "user-123",
      user_name: "Jane Doe",
      user_avatar: null,
      rating: 4,
      comment: "Updated thoughts",
      created_at: "2026-11-30T12:00:00Z",
      updated_at: "2026-11-30T12:05:00Z",
    };
    const single = vi.fn().mockResolvedValue({ data: updatedRow, error: null });
    const select = vi.fn().mockReturnValue({ single });
    const eqUser = vi.fn().mockReturnValue({ select });
    const eqId = vi.fn().mockReturnValue({ eq: eqUser });
    const update = vi.fn().mockReturnValue({ eq: eqId });
    const mockClient = { from: vi.fn().mockReturnValue({ update }) };

    const okRes = await handleUpdateReview(
      new Request("http://localhost:3005/api/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "rev-1", rating: 4, comment: "Updated thoughts" }),
      }),
      makeMemberAuth(mockClient)
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ review: updatedRow });
    expect(eqId).toHaveBeenCalledWith("id", "rev-1");
    expect(eqUser).toHaveBeenCalledWith("user_id", "user-123");
  });

  it("handles DELETE review auth guard, missing id, owner delete, and admin delete", async () => {
    const guestRes = await handleDeleteReview(
      new Request("http://localhost:3005/api/reviews?id=rev-1", { method: "DELETE" }),
      makeGuestAuth()
    );
    expect(guestRes.status).toBe(401);

    const missingIdRes = await handleDeleteReview(
      new Request("http://localhost:3005/api/reviews", { method: "DELETE" }),
      makeMemberAuth({})
    );
    expect(missingIdRes.status).toBe(400);

    const eqUser = vi.fn().mockResolvedValue({ error: null });
    const eqIdOwner = vi.fn().mockReturnValue({ eq: eqUser });
    const delOwner = vi.fn().mockReturnValue({ eq: eqIdOwner });
    const mockOwnerClient = { from: vi.fn().mockReturnValue({ delete: delOwner }) };

    const ownerRes = await handleDeleteReview(
      new Request("http://localhost:3005/api/reviews?id=rev-1", { method: "DELETE" }),
      makeMemberAuth(mockOwnerClient, "member")
    );
    expect(ownerRes.status).toBe(200);
    expect(await ownerRes.json()).toEqual({ deleted: true });
    expect(eqIdOwner).toHaveBeenCalledWith("id", "rev-1");
    expect(eqUser).toHaveBeenCalledWith("user_id", "user-123");

    const eqIdAdmin = vi.fn().mockResolvedValue({ error: null });
    const delAdmin = vi.fn().mockReturnValue({ eq: eqIdAdmin });
    const mockAdminClient = { from: vi.fn().mockReturnValue({ delete: delAdmin }) };

    const adminRes = await handleDeleteReview(
      new Request("http://localhost:3005/api/reviews?id=rev-2", { method: "DELETE" }),
      makeMemberAuth(mockAdminClient, "admin")
    );
    expect(adminRes.status).toBe(200);
    expect(await adminRes.json()).toEqual({ deleted: true });
    expect(eqIdAdmin).toHaveBeenCalledWith("id", "rev-2");
  });
});
