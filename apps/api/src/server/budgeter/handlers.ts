import { NextResponse } from "next/server";
import type { RequestAuthContext } from "../security/guard";
import {
  isValidIsoDate,
  normalizeDebt,
  normalizeDebtPayment,
  normalizeRecurring,
  normalizeTransaction,
  normalizeWallet,
  roundMoney,
  signedDelta,
  STARTER_LABELS,
  validateLabelInput,
  validateRecurringInput,
  validateTransactionInput,
  validateWalletInput,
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

export async function handleBudgeterBootstrap(
  _req: Request,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const db = auth.supabaseClient as any;
  const userId = auth.user.id;

  try {
    const [walletRes, labelsRes, recurringRes, txRes, skipsRes, debtsRes, paymentsRes] = await Promise.all([
      db.from("budgeter_wallets").select("*").eq("user_id", userId).maybeSingle(),
      db.from("budgeter_labels").select("*").eq("user_id", userId).order("name", { ascending: true }),
      db
        .from("budgeter_recurring_items")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      db
        .from("budgeter_transactions")
        .select("*")
        .eq("user_id", userId)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false }),
      db
        .from("budgeter_recurring_skips")
        .select("*")
        .eq("user_id", userId)
        .order("skip_date", { ascending: true }),
      db
        .from("debts")
        .select("*")
        .eq("user_id", userId)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false }),
      db
        .from("debt_payments")
        .select("*")
        .eq("user_id", userId)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

    const firstError =
      walletRes.error ||
      labelsRes.error ||
      recurringRes.error ||
      txRes.error ||
      skipsRes.error ||
      debtsRes.error ||
      paymentsRes.error;
    if (firstError) {
      return NextResponse.json({ error: firstError.message }, { status: 500 });
    }

    let walletRow = walletRes.data;
    if (!walletRow) {
      const { data: createdWallet, error: createWalletErr } = await db
        .from("budgeter_wallets")
        .upsert({ user_id: userId, current_balance: 0, currency: "PHP" }, { onConflict: "user_id" })
        .select()
        .single();
      if (createWalletErr) {
        return NextResponse.json({ error: createWalletErr.message }, { status: 500 });
      }
      walletRow = createdWallet;
    }

    let labels = Array.isArray(labelsRes.data) ? labelsRes.data : [];
    if (labels.length === 0) {
      const seedRows = STARTER_LABELS.map((l) => ({
        user_id: userId,
        name: l.name,
        icon: l.icon,
        color: l.color,
        kind: l.kind,
      }));
      const { data: seeded } = await db.from("budgeter_labels").insert(seedRows).select();
      if (Array.isArray(seeded)) {
        labels = [...seeded].sort((a, b) => String(a.name).localeCompare(String(b.name)));
      }
    }

    return NextResponse.json({
      wallet: normalizeWallet(walletRow),
      labels,
      recurringItems: (recurringRes.data ?? []).map(normalizeRecurring),
      transactions: (txRes.data ?? []).map(normalizeTransaction),
      skips: skipsRes.data ?? [],
      debts: (debtsRes.data ?? []).map(normalizeDebt),
      debtPayments: (paymentsRes.data ?? []).map(normalizeDebtPayment),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load budgeter data" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterUpdateWallet(
  req: Request,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const body = await parseJson(req);
  const validated = validateWalletInput(body);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const db = auth.supabaseClient as any;
    const { data: existing } = await db
      .from("budgeter_wallets")
      .select("*")
      .eq("user_id", auth.user.id)
      .maybeSingle();

    const payload = {
      user_id: auth.user.id,
      current_balance:
        validated.current_balance ?? Number(existing?.current_balance ?? 0),
      currency: validated.currency ?? existing?.currency ?? "PHP",
    };

    const { data, error } = await db
      .from("budgeter_wallets")
      .upsert(payload, { onConflict: "user_id" })
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to update wallet" },
        { status: 500 }
      );
    }

    return NextResponse.json({ wallet: normalizeWallet(data) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update wallet" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterCreateLabel(
  req: Request,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const body = await parseJson(req);
  const validated = validateLabelInput(body, false);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const db = auth.supabaseClient as any;
    const { data, error } = await db
      .from("budgeter_labels")
      .insert({ user_id: auth.user.id, ...validated })
      .select()
      .single();

    if (error || !data) {
      const status = error?.code === "23505" ? 409 : 500;
      return NextResponse.json(
        { error: error?.message ?? "Failed to create label" },
        { status }
      );
    }
    return NextResponse.json({ label: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create label" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterUpdateLabel(
  req: Request,
  id: string,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const body = await parseJson(req);
  const validated = validateLabelInput(body, true);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const db = auth.supabaseClient as any;
    const { data, error } = await db
      .from("budgeter_labels")
      .update(validated)
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Label not found" },
        { status: error?.code === "PGRST116" ? 404 : 500 }
      );
    }
    return NextResponse.json({ label: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update label" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterDeleteLabel(
  _req: Request,
  id: string,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  try {
    const db = auth.supabaseClient as any;
    const { error } = await db
      .from("budgeter_labels")
      .delete()
      .eq("id", id)
      .eq("user_id", auth.user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete label" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterCreateRecurring(
  req: Request,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const body = await parseJson(req);
  const validated = validateRecurringInput(body, false);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const db = auth.supabaseClient as any;
    const { data, error } = await db
      .from("budgeter_recurring_items")
      .insert({ user_id: auth.user.id, ...validated })
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to create recurring item" },
        { status: 500 }
      );
    }
    return NextResponse.json({ recurringItem: normalizeRecurring(data) }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create recurring item" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterUpdateRecurring(
  req: Request,
  id: string,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const body = await parseJson(req);
  const validated = validateRecurringInput(body, true);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const db = auth.supabaseClient as any;
    const { data, error } = await db
      .from("budgeter_recurring_items")
      .update(validated)
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Recurring item not found" },
        { status: error?.code === "PGRST116" ? 404 : 500 }
      );
    }
    return NextResponse.json({ recurringItem: normalizeRecurring(data) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update recurring item" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterDeleteRecurring(
  _req: Request,
  id: string,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  try {
    const db = auth.supabaseClient as any;
    const { error } = await db
      .from("budgeter_recurring_items")
      .delete()
      .eq("id", id)
      .eq("user_id", auth.user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete recurring item" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterToggleSkip(
  req: Request,
  id: string,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const body = (await parseJson(req)) as { skip_date?: unknown; skipped?: unknown } | null;
  if (!body || !isValidIsoDate(body.skip_date)) {
    return NextResponse.json({ error: "skip_date must be a valid YYYY-MM-DD date" }, { status: 400 });
  }
  const skipDate = body.skip_date;
  const skipped = typeof body.skipped === "boolean" ? body.skipped : true;

  try {
    const db = auth.supabaseClient as any;
    if (skipped) {
      const { data, error } = await db
        .from("budgeter_recurring_skips")
        .upsert(
          {
            user_id: auth.user.id,
            recurring_item_id: id,
            skip_date: skipDate,
          },
          { onConflict: "recurring_item_id,skip_date" }
        )
        .select()
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ skipped: true, skip: data });
    }

    const { error } = await db
      .from("budgeter_recurring_skips")
      .delete()
      .eq("user_id", auth.user.id)
      .eq("recurring_item_id", id)
      .eq("skip_date", skipDate);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ skipped: false, skip: null });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to toggle skip" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterCreateTransaction(
  req: Request,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const body = await parseJson(req);
  const validated = validateTransactionInput(body, false);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  const rawAdjust = (body as { adjustWallet?: unknown } | null)?.adjustWallet;
  const adjustWallet = typeof rawAdjust === "boolean" ? rawAdjust : true;

  try {
    const db = auth.supabaseClient as any;
    const { data, error } = await db
      .from("budgeter_transactions")
      .insert({
        user_id: auth.user.id,
        ...validated,
        applied_to_wallet: adjustWallet,
      })
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to create transaction" },
        { status: 500 }
      );
    }

    const tx = normalizeTransaction(data);
    let wallet = null;
    if (adjustWallet) {
      wallet = await adjustWalletBalance(db, auth.user.id, signedDelta(tx.type, tx.amount));
    }

    return NextResponse.json({ transaction: tx, wallet }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create transaction" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterUpdateTransaction(
  req: Request,
  id: string,
  auth?: RequestAuthContext
): Promise<Response> {
  if (!requireUserSession(auth)) return unauthorized();
  const body = await parseJson(req);
  const validated = validateTransactionInput(body, true);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const db = auth.supabaseClient as any;
    const { data: existing, error: fetchErr } = await db
      .from("budgeter_transactions")
      .select("*")
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    const { data, error } = await db
      .from("budgeter_transactions")
      .update(validated)
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .select()
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to update transaction" },
        { status: 500 }
      );
    }

    const nextTx = normalizeTransaction(data);
    let wallet = null;
    const oldTx = normalizeTransaction(existing);
    if (oldTx.applied_to_wallet && nextTx.applied_to_wallet) {
      const diff = signedDelta(nextTx.type, nextTx.amount) - signedDelta(oldTx.type, oldTx.amount);
      if (diff !== 0) {
        wallet = await adjustWalletBalance(db, auth.user.id, diff);
      }
    } else if (!oldTx.applied_to_wallet && nextTx.applied_to_wallet) {
      wallet = await adjustWalletBalance(db, auth.user.id, signedDelta(nextTx.type, nextTx.amount));
    } else if (oldTx.applied_to_wallet && !nextTx.applied_to_wallet) {
      wallet = await adjustWalletBalance(db, auth.user.id, -signedDelta(oldTx.type, oldTx.amount));
    }

    return NextResponse.json({ transaction: nextTx, wallet });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update transaction" },
      { status: 500 }
    );
  }
}

export async function handleBudgeterDeleteTransaction(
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
      .from("budgeter_transactions")
      .select("*")
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    const { error } = await db
      .from("budgeter_transactions")
      .delete()
      .eq("id", id)
      .eq("user_id", auth.user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    let wallet = null;
    const oldTx = normalizeTransaction(existing);
    if (revertWallet && oldTx.applied_to_wallet) {
      wallet = await adjustWalletBalance(db, auth.user.id, -signedDelta(oldTx.type, oldTx.amount));
    }

    return NextResponse.json({ deleted: true, wallet });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete transaction" },
      { status: 500 }
    );
  }
}
