import { describe, expect, it } from "vitest";
import type { RequestAuthContext } from "../security/guard";
import {
  handleBudgeterBootstrap,
  handleBudgeterCreateLabel,
  handleBudgeterCreateRecurring,
  handleBudgeterCreateTransaction,
  handleBudgeterDeleteTransaction,
  handleBudgeterToggleSkip,
  handleBudgeterUpdateWallet,
} from "./handlers";

function createFakeSupabase() {
  const store: Record<string, Array<Record<string, unknown>>> = {
    budgeter_wallets: [],
    budgeter_labels: [],
    budgeter_recurring_items: [],
    budgeter_transactions: [],
    budgeter_recurring_skips: [],
  };
  let seq = 1;

  function makeQuery(table: string) {
    let rows = [...(store[table] ?? [])];
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];

    const applyFilters = () => rows.filter((r) => filters.every((f) => f(r)));

    const api: any = {
      select: () => api,
      order: () => api,
      eq: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val);
        return api;
      },
      maybeSingle: async () => {
        const list = applyFilters();
        return { data: list[0] ?? null, error: null };
      },
      single: async () => {
        const list = applyFilters();
        if (list.length === 0) return { data: null, error: { code: "PGRST116", message: "Not found" } };
        return { data: list[0], error: null };
      },
      insert: (payload: Record<string, unknown> | Array<Record<string, unknown>>) => {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted = items.map((item) => {
          const rec = {
            id: item.id ?? `${table}-${seq++}`,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...item,
          };
          store[table].push(rec);
          return rec;
        });
        rows = inserted;
        return {
          select: () => ({
            single: async () => ({ data: inserted[0], error: null }),
            then: (resolve: (v: unknown) => void) => resolve({ data: inserted, error: null }),
          }),
        };
      },
      upsert: (payload: Record<string, unknown>, opts?: { onConflict?: string }) => {
        const conflictCols = (opts?.onConflict ?? "id").split(",").map((c) => c.trim());
        const idx = store[table].findIndex((r) =>
          conflictCols.every((c) => r[c] === payload[c])
        );
        let rec: Record<string, unknown>;
        if (idx >= 0) {
          rec = { ...store[table][idx], ...payload, updated_at: new Date().toISOString() };
          store[table][idx] = rec;
        } else {
          rec = {
            id: payload.id ?? `${table}-${seq++}`,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...payload,
          };
          store[table].push(rec);
        }
        rows = [rec];
        return {
          select: () => ({
            single: async () => ({ data: rec, error: null }),
          }),
        };
      },
      update: (payload: Record<string, unknown>) => ({
        eq: (col: string, val: unknown) => {
          filters.push((r) => r[col] === val);
          return {
            eq: (col2: string, val2: unknown) => {
              filters.push((r) => r[col2] === val2);
              const target = applyFilters();
              for (const row of target) Object.assign(row, payload);
              rows = target;
              return {
                select: () => ({
                  single: async () =>
                    target[0]
                      ? { data: target[0], error: null }
                      : { data: null, error: { code: "PGRST116", message: "Not found" } },
                }),
              };
            },
          };
        },
      }),
      delete: () => {
        const delFilters: Array<(row: Record<string, unknown>) => boolean> = [];
        const delApi: any = {
          eq: (col: string, val: unknown) => {
            delFilters.push((r) => r[col] === val);
            return delApi;
          },
          then: (resolve: (v: unknown) => void) => {
            store[table] = store[table].filter((r) => !delFilters.every((f) => f(r)));
            resolve({ error: null });
          },
        };
        return delApi;
      },
      then: (resolve: (v: unknown) => void) => {
        resolve({ data: applyFilters(), error: null });
      },
    };
    return api;
  }

  return {
    store,
    from: (table: string) => makeQuery(table),
  };
}

function makeAuth(client: unknown, isAnonymous = false): RequestAuthContext {
  return {
    userId: "user-1",
    role: isAnonymous ? "guest" : "member",
    roles: [isAnonymous ? "guest" : "member"],
    isAuthenticated: !isAnonymous,
    isAnonymous,
    user: { id: "user-1", is_anonymous: isAnonymous },
    supabaseClient: client,
  };
}

describe("budgeter API handlers", () => {
  it("returns 401 when no user session is attached", async () => {
    const res = await handleBudgeterBootstrap(new Request("http://localhost/budgeter/bootstrap"));
    expect(res.status).toBe(401);
  });

  it("bootstraps default wallet and starter labels for anonymous guest sessions", async () => {
    const db = createFakeSupabase();
    const auth = makeAuth(db, true);

    const res = await handleBudgeterBootstrap(
      new Request("http://localhost/budgeter/bootstrap"),
      auth
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      wallet: { current_balance: number; currency: string };
      labels: Array<{ name: string; icon: string }>;
    };
    expect(json.wallet).toMatchObject({ current_balance: 0, currency: "PHP" });
    expect(json.labels.length).toBeGreaterThanOrEqual(10);
    expect(json.labels.some((l) => l.name === "Streaming" && l.icon === "Tv")).toBe(true);
  });

  it("updates wallet, creates recurring item, toggles skip, and syncs wallet with one-time tx", async () => {
    const db = createFakeSupabase();
    const auth = makeAuth(db);

    const walletRes = await handleBudgeterUpdateWallet(
      new Request("http://localhost/budgeter/wallet", {
        method: "PATCH",
        body: JSON.stringify({ current_balance: 10000, currency: "PHP" }),
      }),
      auth
    );
    expect(walletRes.status).toBe(200);

    const labelRes = await handleBudgeterCreateLabel(
      new Request("http://localhost/budgeter/labels", {
        method: "POST",
        body: JSON.stringify({ name: "Cloud", icon: "Cloud", color: "blue", kind: "expense" }),
      }),
      auth
    );
    expect(labelRes.status).toBe(201);

    const recRes = await handleBudgeterCreateRecurring(
      new Request("http://localhost/budgeter/recurring", {
        method: "POST",
        body: JSON.stringify({
          title: "YouTube Premium",
          amount: 300,
          type: "expense",
          cadence: "monthly",
          day_of_month: 2,
          start_date: "2026-01-02",
        }),
      }),
      auth
    );
    expect(recRes.status).toBe(201);
    const recJson = (await recRes.json()) as { recurringItem: { id: string; amount: number } };
    expect(recJson.recurringItem.amount).toBe(300);

    const skipRes = await handleBudgeterToggleSkip(
      new Request("http://localhost/budgeter/recurring/1/skip", {
        method: "POST",
        body: JSON.stringify({ skip_date: "2026-06-02", skipped: true }),
      }),
      recJson.recurringItem.id,
      auth
    );
    expect(skipRes.status).toBe(200);
    expect(await skipRes.json()).toMatchObject({ skipped: true });

    const txRes = await handleBudgeterCreateTransaction(
      new Request("http://localhost/budgeter/transactions", {
        method: "POST",
        body: JSON.stringify({
          title: "Groceries",
          amount: 1250,
          type: "expense",
          date: "2026-12-31",
          adjustWallet: true,
        }),
      }),
      auth
    );
    expect(txRes.status).toBe(201);
    const txJson = (await txRes.json()) as {
      transaction: { id: string };
      wallet: { current_balance: number };
    };
    expect(txJson.wallet.current_balance).toBe(8750);

    const delRes = await handleBudgeterDeleteTransaction(
      new Request(`http://localhost/budgeter/transactions/${txJson.transaction.id}`, {
        method: "DELETE",
      }),
      txJson.transaction.id,
      auth
    );
    expect(delRes.status).toBe(200);
    const delJson = (await delRes.json()) as { wallet: { current_balance: number } };
    expect(delJson.wallet.current_balance).toBe(10000);
  });
});
