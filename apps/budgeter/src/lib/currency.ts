import type { BudgeterCurrency } from "./types";

export const CURRENCY_META: Record<
  BudgeterCurrency,
  { symbol: string; locale: string; label: string; decimals: number }
> = {
  PHP: { symbol: "₱", locale: "en-PH", label: "Philippine Peso (₱)", decimals: 2 },
  USD: { symbol: "$", locale: "en-US", label: "US Dollar ($)", decimals: 2 },
  EUR: { symbol: "€", locale: "en-IE", label: "Euro (€)", decimals: 2 },
  JPY: { symbol: "¥", locale: "ja-JP", label: "Japanese Yen (¥)", decimals: 0 },
  SGD: { symbol: "S$", locale: "en-SG", label: "Singapore Dollar (S$)", decimals: 2 },
};

export const CURRENCY_LIST: BudgeterCurrency[] = ["PHP", "USD", "EUR", "JPY", "SGD"];

export function formatCurrency(
  amount: number,
  currency: BudgeterCurrency = "PHP",
  options?: { signed?: boolean; compact?: boolean }
): string {
  const meta = CURRENCY_META[currency] ?? CURRENCY_META.PHP;
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? "-" : options?.signed && safe > 0 ? "+" : "";

  if (options?.compact && abs >= 1000) {
    if (abs >= 1_000_000) {
      return `${sign}${meta.symbol}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
    }
    const k = abs / 1000;
    const formattedK = Number.isInteger(k) || k >= 100 ? k.toFixed(0) : k.toFixed(1).replace(/\.0$/, "");
    return `${sign}${meta.symbol}${formattedK}k`;
  }

  const formatted = new Intl.NumberFormat(meta.locale, {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(abs);

  return `${sign}${meta.symbol}${formatted}`;
}
