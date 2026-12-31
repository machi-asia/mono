import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useBudgeter } from "./useBudgeter";

const toastMock = vi.fn();

vi.mock("@mono/auth", () => ({
  useAuth: () => ({
    user: { id: "u1", is_anonymous: true },
    session: { access_token: "tok-123" },
    isLoading: false,
  }),
}));

vi.mock("@mono/components", () => ({
  useToast: () => ({ toast: toastMock }),
}));

describe("useBudgeter", () => {
  beforeEach(() => {
    toastMock.mockReset();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes("/api/budgeter/bootstrap")) {
          return new Response(
            JSON.stringify({
              wallet: { user_id: "u1", current_balance: 5000, currency: "PHP", created_at: "", updated_at: "" },
              labels: [{ id: "l1", user_id: "u1", name: "Streaming", icon: "Tv", color: "violet", kind: "expense", created_at: "" }],
              recurringItems: [],
              transactions: [],
              skips: [],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/budgeter/transactions") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              transaction: {
                id: "tx-1",
                user_id: "u1",
                title: "Coffee",
                amount: 150,
                type: "expense",
                date: "2026-12-31",
                label_id: null,
                icon_override: null,
                note: "",
                applied_to_wallet: true,
                created_at: "",
                updated_at: "",
              },
              wallet: { user_id: "u1", current_balance: 4850, currency: "PHP", created_at: "", updated_at: "" },
            }),
            { status: 201 }
          );
        }
        if (url.includes("/api/budgeter/debts") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              debt: {
                id: "d-1",
                user_id: "u1",
                person: "Juan",
                amount: 1000,
                direction: "they_owe_me",
                note: "Dinner",
                date: "2026-12-31",
                due_date: null,
                settled: false,
                applied_to_wallet: false,
                created_at: "",
              },
              wallet: null,
            }),
            { status: 201 }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );
  });

  it("bootstraps state and updates wallet balance after logging a transaction", async () => {
    const { result } = renderHook(() => useBudgeter());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.wallet.current_balance).toBe(5000);
    expect(result.current.labels).toHaveLength(1);

    await act(async () => {
      await result.current.createTransaction({
        title: "Coffee",
        amount: 150,
        type: "expense",
        date: "2026-12-31",
        adjustWallet: true,
      });
    });

    expect(result.current.transactions).toHaveLength(1);
    expect(result.current.wallet.current_balance).toBe(4850);
    expect(toastMock).toHaveBeenCalled();

    await act(async () => {
      await result.current.createDebt({
        person: "Juan",
        amount: 1000,
        direction: "they_owe_me",
        date: "2026-12-31",
        note: "Dinner",
      });
    });
    expect(result.current.debts).toHaveLength(1);
  });

  it("reports a clear diagnostic message when the API server cannot be reached", async () => {
    const { result } = renderHook(() => useBudgeter());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("NetworkError when attempting to fetch resource.");
      })
    );

    await expect(
      result.current.createDebt({
        person: "Smarter Home",
        amount: 20000,
        direction: "they_owe_me",
        date: "2026-12-31",
      })
    ).rejects.toThrow(/Cannot reach Budgeter API at .*\/api\/budgeter\/debts/i);
  });
});
