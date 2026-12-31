import { describe, expect, it } from "vitest";
import type { RequestAuthContext } from "../security/guard";
import {
  handleBudgeterAddDebtPayment,
  handleBudgeterCreateDebt,
  handleBudgeterDeleteDebt,
  handleBudgeterDeleteDebtPayment,
  handleBudgeterSettleContact,
  handleBudgeterUpdateDebt,
} from "./debts";

function makeMockAuth(seed: Record<string, any[]> = {}): RequestAuthContext {
  const tables: Record<string, any[]> = {
    budgeter_wallets: [{ user_id: "u1", current_balance: 1000, currency: "PHP" }],
    debts: [],
    debt_payments: [],
    ...seed,
  };
  let seq = 1;

  const makeQuery = (table: string) => {
    const filters: Array<(row: any) => boolean> = [];
    let pendingInsert: any = null;
    let pendingUpdate: any = null;
    let pendingDelete = false;
    let upsertMode = false;

    const applyFilters = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));

    const execute = () => {
      if (!tables[table]) tables[table] = [];
      if (pendingInsert) {
        if (upsertMode) {
          const idx = tables[table].findIndex((r) => r.user_id === pendingInsert.user_id);
          if (idx >= 0) {
            tables[table][idx] = { ...tables[table][idx], ...pendingInsert };
            return { data: tables[table][idx], error: null };
          }
        }
        const row = { id: `${table}-${seq++}`, created_at: "2026-12-31T00:00:00Z", ...pendingInsert };
        tables[table].push(row);
        return { data: row, error: null };
      }
      if (pendingUpdate) {
        const matched = applyFilters();
        matched.forEach((r) => Object.assign(r, pendingUpdate));
        return { data: matched[0] ?? null, error: null };
      }
      if (pendingDelete) {
        const matched = applyFilters();
        const ids = new Set(matched);
        tables[table] = tables[table].filter((r) => !ids.has(r));
        if (table === "debts") {
          const deletedDebtIds = new Set(matched.map((d) => d.id));
          tables.debt_payments = tables.debt_payments.filter((p) => !deletedDebtIds.has(p.debt_id));
        }
        return { data: matched, error: null };
      }
      return { data: applyFilters(), error: null };
    };

    const builder: any = {
      select() { return builder; },
      insert(val: any) { pendingInsert = val; return builder; },
      upsert(val: any) { pendingInsert = val; upsertMode = true; return builder; },
      update(val: any) { pendingUpdate = val; return builder; },
      delete() { pendingDelete = true; return builder; },
      eq(col: string, val: any) { filters.push((r) => r[col] === val); return builder; },
      ilike(col: string, val: any) {
        filters.push((r) => String(r[col] ?? "").toLowerCase() === String(val).toLowerCase());
        return builder;
      },
      async maybeSingle() {
        const res = execute();
        return { data: Array.isArray(res.data) ? res.data[0] ?? null : res.data, error: res.error };
      },
      async single() {
        const res = execute();
        const row = Array.isArray(res.data) ? res.data[0] ?? null : res.data;
        return { data: row, error: row ? null : { message: "Not found" } };
      },
      then(resolve: any) {
        return Promise.resolve(execute()).then(resolve);
      },
    };
    return builder;
  };

  return {
    user: { id: "u1" } as any,
    supabaseClient: { from: (t: string) => makeQuery(t) } as any,
  } as RequestAuthContext;
}

describe("budgeter debt & partial payment handlers", () => {
  it("creates debt with opt-in wallet sync off by default and handles partial payments until auto-settled", async () => {
    const auth = makeMockAuth();

    const createRes = await handleBudgeterCreateDebt(
      new Request("http://localhost:3005/api/budgeter/debts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          person: "Juan",
          amount: 1000,
          direction: "they_owe_me",
          note: "Concert ticket",
          date: "2026-12-31",
        }),
      }),
      auth
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { debt: any; wallet: any };
    expect(created.debt.applied_to_wallet).toBe(false);
    expect(created.wallet).toBeNull();

    // First partial payment (1/4 = 250) with wallet sync ON -> adds 250 to wallet (1000 -> 1250)
    const pay1Res = await handleBudgeterAddDebtPayment(
      new Request(`http://localhost:3005/api/budgeter/debts/${created.debt.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: 250, date: "2026-12-31", note: "1/4", adjustWallet: true }),
      }),
      created.debt.id,
      auth
    );
    expect(pay1Res.status).toBe(201);
    const pay1 = (await pay1Res.json()) as { payment: any; debt: any; wallet: any };
    expect(pay1.debt.settled).toBe(false);
    expect(pay1.wallet.current_balance).toBe(1250);

    // Remaining payment (750) auto-settles debt and brings wallet to 2000
    const pay2Res = await handleBudgeterAddDebtPayment(
      new Request(`http://localhost:3005/api/budgeter/debts/${created.debt.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: 750, date: "2026-12-31", adjustWallet: true }),
      }),
      created.debt.id,
      auth
    );
    const pay2 = (await pay2Res.json()) as { payment: any; debt: any; wallet: any };
    expect(pay2.debt.settled).toBe(true);
    expect(pay2.wallet.current_balance).toBe(2000);

    // Deleting second payment reopens debt and reverts wallet to 1250
    const delPayRes = await handleBudgeterDeleteDebtPayment(
      new Request(`http://localhost:3005/api/budgeter/debts/${created.debt.id}/payments/${pay2.payment.id}`, {
        method: "DELETE",
      }),
      created.debt.id,
      pay2.payment.id,
      auth
    );
    const delPay = (await delPayRes.json()) as { deleted: boolean; debt: any; wallet: any };
    expect(delPay.deleted).toBe(true);
    expect(delPay.debt.settled).toBe(false);
    expect(delPay.wallet.current_balance).toBe(1250);

    // Deleting debt reverts remaining applied payment (1250 -> 1000)
    const delDebtRes = await handleBudgeterDeleteDebt(
      new Request(`http://localhost:3005/api/budgeter/debts/${created.debt.id}`, { method: "DELETE" }),
      created.debt.id,
      auth
    );
    const delDebt = (await delDebtRes.json()) as { deleted: boolean; wallet: any };
    expect(delDebt.deleted).toBe(true);
    expect(delDebt.wallet.current_balance).toBe(1000);
  });

  it("handles i_owe_them wallet direction and settle-contact batch settlement", async () => {
    const auth = makeMockAuth();

    const d1Res = await handleBudgeterCreateDebt(
      new Request("http://localhost:3005/api/budgeter/debts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          person: "Alyssa",
          amount: 400,
          direction: "i_owe_them",
          adjustWallet: true,
        }),
      }),
      auth
    );
    const d1 = (await d1Res.json()) as { debt: any; wallet: any };
    expect(d1.wallet.current_balance).toBe(1400); // borrowed 400

    const d2Res = await handleBudgeterUpdateDebt(
      new Request(`http://localhost:3005/api/budgeter/debts/${d1.debt.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settled: true, adjustWallet: true }),
      }),
      d1.debt.id,
      auth
    );
    const d2 = (await d2Res.json()) as { debt: any; payment: any; wallet: any };
    expect(d2.debt.settled).toBe(true);
    expect(d2.payment.amount).toBe(400);
    expect(d2.wallet.current_balance).toBe(1000); // paid back 400

    // Settle contact on two open debts of opposite directions
    await handleBudgeterCreateDebt(
      new Request("http://localhost:3005/api/budgeter/debts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ person: "Mark", amount: 500, direction: "they_owe_me" }),
      }),
      auth
    );
    await handleBudgeterCreateDebt(
      new Request("http://localhost:3005/api/budgeter/debts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ person: "Mark", amount: 200, direction: "i_owe_them" }),
      }),
      auth
    );

    const settleRes = await handleBudgeterSettleContact(
      new Request("http://localhost:3005/api/budgeter/debts/settle-contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ person: "mark", adjustWallet: true }),
      }),
      auth
    );
    const settled = (await settleRes.json()) as { settledIds: string[]; payments: any[]; wallet: any };
    expect(settled.settledIds).toHaveLength(2);
    expect(settled.payments).toHaveLength(2);
    expect(settled.wallet.current_balance).toBe(1300); // +500 -200
  });
});
