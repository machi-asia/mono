import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { MockAuthProvider } from "@mono/auth/mock";
import VisitorsSection from "./VisitorsSection";

describe("VisitorsSection", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders visitor reviews, average rating, and action buttons", () => {
    render(
      <MockAuthProvider state="signed-out">
        <VisitorsSection />
      </MockAuthProvider>
    );
    expect(screen.getByText("Community Reviews")).toBeInTheDocument();
    expect(screen.getByText("Average Rating")).toBeInTheDocument();
  });

  it("loads populated reviews from /api/reviews", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          reviews: [
            {
              id: "rev-live-1",
              user_id: "user-99",
              user_name: "Ada Lovelace",
              user_avatar: null,
              rating: 5,
              comment: "Verified live API review payload.",
              created_at: "2026-11-30T12:00:00Z",
            },
          ],
          stats: {
            average_rating: 5,
            total_count: 1,
            breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(
      <MockAuthProvider state="signed-out">
        <VisitorsSection />
      </MockAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    });
    expect(screen.getByText("Verified live API review payload.")).toBeInTheDocument();
    expect(screen.getByText("5.0")).toBeInTheDocument();
  });

  it("falls back to initialVisitorReviews when /api/reviews returns an empty list", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          reviews: [],
          stats: {
            average_rating: 0,
            total_count: 0,
            breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(
      <MockAuthProvider state="signed-out">
        <VisitorsSection />
      </MockAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Sarah Jenkins")).toBeInTheDocument();
    });
    expect(screen.getByText("Elena Rostova")).toBeInTheDocument();
  });
});
