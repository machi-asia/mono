import { NextResponse } from "next/server";
import type { DebtDirection, DebtPaymentRecord, DebtRecord } from "@mono/database";
import type { RequestAuthContext } from "../security/guard";
import {
  debtCreationWalletDelta,
  debtPaymentWalletDelta,
  normalizeDebt,
  normalizeDebtPayment,
  normalizeWallet,
  roundMoney,
  validateDebtInput,
  validateDebtPaymentInput,
} from "./validation";

function requireUserSession(auth?: RequestAuthContext): auth is RequestAuthContext & {
  user: NonNullable<RequestAuthContext["user"]>;
  supabaseClient: NonNullable<RequestAuthContext["supabaseClient"]>;
} {
  return Boolean(auth && auth.user && auth.supabaseClient);
}

function unauthorized() {
  return NextResponse.json({ error: "Authentication required" }, { status: 401 });
}

async function parseJson(req: Request): Promise<unknown | null> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

async function adjustWalletBalance(
  supabase: any,
  userId: string,
  delta: number
): Promise<ReturnType<typeof normalizeWallet> | null> {
  if (!delta) return null;
  const { data: existing } = await supabase
    .from("budgeter_wallets")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  const currentBal = Number(existing?.current_balance ?? 0);
  const currency = existing?.currency ?? "PHP";
  const nextBalance = roundMoney(currentBal + delta);

  const { data: updated, error } = await supabase
    .from("budgeter_wallets")
    .upsert(
      { user_id: userId, current_balance: nextBalance, currency },
      { onConflict: "user_id" }
    )
    .select()
    .single();

  if (error || !updated) return null;
  return normalizeWallet(updated);
}

async function sumPaymentsForDebt(db: any, debtId: string, userId: string): Promise<number> {
  const { data } = await db
    .from("debt_payments")
    .select("amount")
    .eq("debt_id", debtId)
    .eq("user_id", userId);
  if (!Array.isArray(data)) return 0;
  return roundMoney(data.reduce((sum: number, row: { amount?: unknown }) => sum + Number(row.amount ?? 0), 0));
}

export async function handleBudgeterCreateDebt(
  req: Request,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const body = await parseJson(req);
  const validated = validateDebtInput(body, false);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  const rawAdjust = (body as { adjustWallet?: unknown } | null)?.adjustWallet;
  const adjustWallet = typeof rawAdjust === "boolean" ? rawAdjust : false;

  try {
    const db = auth.supabaseClient as any;
    const { data, error } = await db
      .from("debts")
      .insert({
        user_id: auth.user.id,
        person: validated.person,
        amount: validated.amount,
        direction: validated.direction,
        note: validated.note ?? "",
        date: validated.date,
        due_date: validated.due_date ?? null,
        settled: false,
        applied_to_wallet: adjustWallet,
      })
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to create debt" },
        { status: 500 }
      );
    }

    const debt = normalizeDebt(data);
    let wallet = null;
    if (adjustWallet) {
      wallet = await adjustWalletBalance(
        db,
        auth.user.id,
        debtCreationWalletDelta(debt.direction, debt.amount)
      );
    }

    return NextResponse.json({ debt, wallet }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create debt" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterUpdateDebt(
  req: Request,
  id: string,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const body = await parseJson(req);
  const validated = validateDebtInput(body, true);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  const rawAdjust = (body as { adjustWallet?: unknown } | null)?.adjustWallet;
  const adjustWallet = typeof rawAdjust === "boolean" ? rawAdjust : true;

  try {
    const db = auth.supabaseClient as any;
    const { data: existing, error: fetchErr } = await db
      .from("debts")
      .select("*")
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Debt not found" }, { status: 404 });
    }

    const oldDebt = normalizeDebt(existing);
    const { data, error } = await db
      .from("debts")
      .update(validated)
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to update debt" },
        { status: 500 }
      );
    }

    const nextDebt = normalizeDebt(data);
    let payment: DebtPaymentRecord | null = null;
    let wallet = null;

    if (!oldDebt.settled && nextDebt.settled && adjustWallet) {
      const paidSoFar = await sumPaymentsForDebt(db, id, auth.user.id);
      const remaining = roundMoney(Math.max(0, nextDebt.amount - paidSoFar));
      if (remaining > 0.005) {
        const payDate = new Date().toISOString().slice(0, 10);
        const { data: createdPayment } = await db
          .from("debt_payments")
          .insert({
            debt_id: id,
            user_id: auth.user.id,
            amount: remaining,
            date: payDate,
            note: "Settled remaining balance",
            applied_to_wallet: true,
          })
          .select()
          .single();
        if (createdPayment) {
          payment = normalizeDebtPayment(createdPayment);
          wallet = await adjustWalletBalance(
            db,
            auth.user.id,
            debtPaymentWalletDelta(nextDebt.direction, remaining)
          );
        }
      }
    }

    return NextResponse.json({ debt: nextDebt, payment, wallet });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update debt" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterDeleteDebt(
  req: Request,
  id: string,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const revertParam = new URL(req.url).searchParams.get("revertWallet");
  const revertWallet = revertParam !== "false";

  try {
    const db = auth.supabaseClient as any;
    const { data: existing } = await db
      .from("debts")
      .select("*")
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: "Debt not found" }, { status: 404 });
    }

    const debt = normalizeDebt(existing);
    const { data: existingPayments } = await db
      .from("debt_payments")
      .select("*")
      .eq("debt_id", id)
      .eq("user_id", auth.user.id);

    const { error } = await db
      .from("debts")
      .delete()
      .eq("id", id)
      .eq("user_id", auth.user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    let wallet = null;
    if (revertWallet) {
      let reverseDelta = 0;
      if (debt.applied_to_wallet) {
        reverseDelta -= debtCreationWalletDelta(debt.direction, debt.amount);
      }
      if (Array.isArray(existingPayments)) {
        for (const p of existingPayments) {
          if (p.applied_to_wallet) {
            reverseDelta -= debtPaymentWalletDelta(debt.direction, Number(p.amount ?? 0));
          }
        }
      }
      reverseDelta = roundMoney(reverseDelta);
      if (reverseDelta !== 0) {
        wallet = await adjustWalletBalance(db, auth.user.id, reverseDelta);
      }
    }

    return NextResponse.json({ deleted: true, wallet });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete debt" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterAddDebtPayment(
  req: Request,
  debtId: string,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const body = await parseJson(req);
  const validated = validateDebtPaymentInput(body);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const db = auth.supabaseClient as any;
    const { data: debtRow, error: debtErr } = await db
      .from("debts")
      .select("*")
      .eq("id", debtId)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (debtErr || !debtRow) {
      return NextResponse.json({ error: "Debt not found" }, { status: 404 });
    }

    const debt = normalizeDebt(debtRow);
    const { data: createdPayment, error: payErr } = await db
      .from("debt_payments")
      .insert({
        debt_id: debtId,
        user_id: auth.user.id,
        amount: validated.amount,
        date: validated.date,
        note: validated.note,
        applied_to_wallet: validated.adjustWallet,
      })
      .select()
      .single();

    if (payErr || !createdPayment) {
      return NextResponse.json(
        { error: payErr?.message ?? "Failed to record payment" },
        { status: 500 }
      );
    }

    const totalPaid = await sumPaymentsForDebt(db, debtId, auth.user.id);
    const shouldSettle = totalPaid >= debt.amount - 0.005;
    let updatedDebt: DebtRecord = debt;
    if (shouldSettle !== debt.settled) {
      const { data: nextDebtRow } = await db
        .from("debts")
        .update({ settled: shouldSettle })
        .eq("id", debtId)
        .eq("user_id", auth.user.id)
        .select()
        .single();
      if (nextDebtRow) {
        updatedDebt = normalizeDebt(nextDebtRow);
      }
    }

    let wallet = null;
    if (validated.adjustWallet) {
      wallet = await adjustWalletBalance(
        db,
        auth.user.id,
        debtPaymentWalletDelta(debt.direction, validated.amount)
      );
    }

    return NextResponse.json(
      {
        payment: normalizeDebtPayment(createdPayment),
        debt: updatedDebt,
        wallet,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to record payment" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterDeleteDebtPayment(
  req: Request,
  debtId: string,
  paymentId: string,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const revertParam = new URL(req.url).searchParams.get("revertWallet");
  const revertWallet = revertParam !== "false";

  try {
    const db = auth.supabaseClient as any;
    const { data: debtRow } = await db
      .from("debts")
      .select("*")
      .eq("id", debtId)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (!debtRow) {
      return NextResponse.json({ error: "Debt not found" }, { status: 404 });
    }
    const debt = normalizeDebt(debtRow);

    const { data: paymentRow } = await db
      .from("debt_payments")
      .select("*")
      .eq("id", paymentId)
      .eq("debt_id", debtId)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (!paymentRow) {
      return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    }
    const payment = normalizeDebtPayment(paymentRow);

    const { error } = await db
      .from("debt_payments")
      .delete()
      .eq("id", paymentId)
      .eq("debt_id", debtId)
      .eq("user_id", auth.user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const totalPaid = await sumPaymentsForDebt(db, debtId, auth.user.id);
    const shouldBeSettled = totalPaid >= debt.amount - 0.005;
    let updatedDebt = debt;
    if (shouldBeSettled !== debt.settled) {
      const { data: nextDebtRow } = await db
        .from("debts")
        .update({ settled: shouldBeSettled })
        .eq("id", debtId)
        .eq("user_id", auth.user.id)
        .select()
        .single();
      if (nextDebtRow) updatedDebt = normalizeDebt(nextDebtRow);
    }

    let wallet = null;
    if (revertWallet && payment.applied_to_wallet) {
      wallet = await adjustWalletBalance(
        db,
        auth.user.id,
        -debtPaymentWalletDelta(debt.direction, payment.amount)
      );
    }

    return NextResponse.json({ deleted: true, debt: updatedDebt, wallet });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete payment" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterSettleContact(
  req: Request,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const body = (await parseJson(req)) as { person?: unknown; adjustWallet?: unknown } | null;
  const person = typeof body?.person === "string" ? body.person.trim() : "";
  if (!person) {
    return NextResponse.json({ error: "Person name is required" }, { status: 400 });
  }
  const adjustWallet = typeof body?.adjustWallet === "boolean" ? body.adjustWallet : true;

  try {
    const db = auth.supabaseClient as any;
    const { data: openRows, error: fetchErr } = await db
      .from("debts")
      .select("*")
      .eq("user_id", auth.user.id)
      .ilike("person", person)
      .eq("settled", false);

    if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    const openDebts: DebtRecord[] = Array.isArray(openRows) ? openRows.map(normalizeDebt) : [];
    const settledIds: string[] = [];
    const payments: DebtPaymentRecord[] = [];
    let netWalletDelta = 0;
    const payDate = new Date().toISOString().slice(0, 10);

    for (const debt of openDebts) {
      const paidSoFar = await sumPaymentsForDebt(db, debt.id, auth.user.id);
      const remaining = roundMoney(Math.max(0, debt.amount - paidSoFar));

      if (adjustWallet && remaining > 0.005) {
        const { data: createdPayment } = await db
          .from("debt_payments")
          .insert({
            debt_id: debt.id,
            user_id: auth.user.id,
            amount: remaining,
            date: payDate,
            note: "Settled all open balances",
            applied_to_wallet: true,
          })
          .select()
          .single();
        if (createdPayment) {
          payments.push(normalizeDebtPayment(createdPayment));
          netWalletDelta += debtPaymentWalletDelta(debt.direction as DebtDirection, remaining);
        }
      }

      const { error: updErr } = await db
        .from("debts")
        .update({ settled: true })
        .eq("id", debt.id)
        .eq("user_id", auth.user.id);
      if (!updErr) {
        settledIds.push(debt.id);
      }
    }

    let wallet = null;
    if (adjustWallet && roundMoney(netWalletDelta) !== 0) {
      wallet = await adjustWalletBalance(db, auth.user.id, roundMoney(netWalletDelta));
    }

    return NextResponse.json({ settledIds, payments, wallet });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to settle contact balances" },
      { status: 500 }
    );
  }
}
