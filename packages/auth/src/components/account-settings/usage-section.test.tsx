import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { UsageSection } from "./usage-section";
import * as db from "@mono/database";

vi.mock("../../client", () => ({
  createClient: () => ({}),
}));

describe("UsageSection", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders role tier and quota gauges for all 4 metrics using stored media counts", async () => {
    vi.spyOn(db, "getUserUsageSummary").mockResolvedValue([
      {
        id: "1",
        user_id: "user-1",
        app: "rose",
        metric: "turns",
        period_type: "daily",
        period_key: db.currentDay(),
        count: 10,
        usage_limit: 60,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        // Stale traffic row should be ignored for stored media quota
        id: "2",
        user_id: "user-1",
        app: "media",
        metric: "storage_bytes",
        period_type: "daily",
        period_key: db.currentDay(),
        count: 9999999,
        usage_limit: 5242880,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ]);
    vi.spyOn(db, "listUserMedia").mockResolvedValue({
      items: [
        {
          id: "m1",
          user_id: "user-1",
          name: "logo.png",
          path: "users/user-1/logo.png",
          url: "https://example.com/logo.png",
          type: "image",
          mime_type: "image/png",
          size: 4096,
          created_at: new Date().toISOString(),
        },
      ],
      total: 1,
      page: 1,
      pageSize: 1000,
      totalPages: 1,
    });

    const user: any = {
      id: "user-1",
      email: "user@example.com",
      app_metadata: { role: "member" },
      user_metadata: { role: "admin" }, // untrusted, should remain member
      is_anonymous: false,
    };

    render(<UsageSection user={user} />);

    expect(screen.getByText("API Usage & Quotas")).toBeInTheDocument();
    expect(screen.getByText("MEMBER TIER")).toBeInTheDocument();
    expect(screen.queryByText("API Gateway Requests")).not.toBeInTheDocument();
    expect(screen.getByText("Rose AI Messages")).toBeInTheDocument();
    expect(screen.queryByText("AI Inference Tokens")).not.toBeInTheDocument();
    expect(screen.getByText("Cloud Media Storage")).toBeInTheDocument();
    expect(await screen.findByText("Storage Limit")).toBeInTheDocument();
    expect(screen.queryByText("Stored Items")).not.toBeInTheDocument();
    expect(screen.queryByText(/25 items/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/All API endpoints/i)).toBeInTheDocument();

    const refreshBtn = screen.getByRole("button", { name: "Refresh usage" });
    fireEvent.click(refreshBtn);
    expect(db.getUserUsageSummary).toHaveBeenCalled();
  });
});
