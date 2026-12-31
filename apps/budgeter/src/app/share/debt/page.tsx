"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Copy, HandCoins } from "lucide-react";
import { AuthNavbar } from "@mono/auth";
import { Button, Card } from "@mono/components";
import { formatCurrency } from "@/lib/currency";
import type { BudgeterCurrency } from "@/lib/types";

const ALLOWED_CURRENCIES: BudgeterCurrency[] = ["PHP", "USD", "EUR", "JPY", "SGD"];

function ShareDebtStatementCard() {
  const router = useRouter();
  const params = useSearchParams();
  const [copied, setCopied] = useState(false);

  const person = params.get("person") || "Contact";
  const amount = Number(params.get("amount") || "0");
  const total = Number(params.get("total") || String(amount));
  const paid = Number(params.get("paid") || "0");
  const direction = params.get("direction") === "i_owe_them" ? "i_owe_them" : "they_owe_me";
  const items = Number(params.get("items") || "1");
  const rawCurrency = (params.get("currency") || "PHP").toUpperCase() as BudgeterCurrency;
  const currency: BudgeterCurrency = ALLOWED_CURRENCIES.includes(rawCurrency) ? rawCurrency : "PHP";

  const safeRemaining = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const safeTotal = Number.isFinite(total) && total > 0 ? total : safeRemaining;
  const safePaid = Number.isFinite(paid) && paid > 0 ? paid : 0;
  const pct = safeTotal > 0 ? Math.min(100, Math.round((safePaid / safeTotal) * 100)) : 0;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in some environments
    }
  };

  return (
    <main className="bdg-share-main">
      <Card>
        <div className="bdg-share-card-body">
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <HandCoins size={22} className="bdg-brand-icon" />
            <h1 className="bdg-section-title">Settlement Statement</h1>
          </div>

          <p className="bdg-section-sub">
            Balance summary across {Number.isFinite(items) ? items : 1} open debt entry(s).
          </p>

          <div className="bdg-share-hero">
            <span className="bdg-muted" style={{ fontSize: "0.78rem", textTransform: "uppercase", fontWeight: 700 }}>
              {direction === "they_owe_me" ? `${person} owes` : `You owe ${person}`}
            </span>
            <div className={`bdg-share-amount ${direction === "they_owe_me" ? "bdg-positive" : "bdg-negative"}`}>
              {formatCurrency(safeRemaining, currency)}
            </div>

            {safePaid > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", marginTop: "var(--space-1)" }}>
                <div className="bdg-debt-progress-head">
                  <span>
                    Paid {formatCurrency(safePaid, currency)} of {formatCurrency(safeTotal, currency)}
                  </span>
                  <span>{pct}%</span>
                </div>
                <div className="bdg-debt-progress-track">
                  <div
                    className={`bdg-debt-progress-fill ${direction === "i_owe_them" ? "outbound" : ""}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            ) : null}
          </div>

          <div className="bdg-share-foot">
            <span
              className="bdg-positive"
              style={{ fontSize: "0.8rem", display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
            >
              <CheckCircle2 size={14} /> {safeRemaining === 0 ? "Settled" : "Ready to settle"}
            </span>
            <div style={{ display: "inline-flex", gap: "var(--space-2)" }}>
              <Button size="sm" variant="secondary" onClick={() => void handleCopy()}>
                <Copy size={14} /> {copied ? "Copied!" : "Copy Link"}
              </Button>
              <Button size="sm" variant="primary" onClick={() => router.push("/")}>
                <ArrowLeft size={14} /> Open Budgeter
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </main>
  );
}

export function ShareDebtPage() {
  return (
    <div className="bdg-body">
      <AuthNavbar
        brand={
          <span className="bdg-brand">
            <HandCoins size={18} className="bdg-brand-icon" />
            <span>Budgeter</span>
          </span>
        }
      />
      <Suspense fallback={<main className="bdg-share-main">Loading statement…</main>}>
        <ShareDebtStatementCard />
      </Suspense>
    </div>
  );
}

export default ShareDebtPage;
