"use client";

import { formatCurrency } from "@/lib/currency";
import type { BudgeterCurrency, MultiMonthTrendPoint } from "@/lib/types";

export interface PnlChartsProps {
  trend: MultiMonthTrendPoint[];
  currency: BudgeterCurrency;
}

export function PnlTrendChart({ trend, currency }: PnlChartsProps) {
  const width = 680;
  const height = 220;
  const padX = 36;
  const padY = 24;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const maxFlow = Math.max(
    100,
    ...trend.map((p) => Math.max(p.totalIncome, p.totalExpense))
  );
  const groupW = plotW / Math.max(1, trend.length);
  const barW = Math.min(26, groupW * 0.28);

  return (
    <div className="bdg-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label="6-month cashflow comparison chart"
      >
        {[0, 0.5, 1].map((ratio) => {
          const y = padY + plotH * (1 - ratio);
          return (
            <g key={ratio}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="var(--color-border-soft)"
                strokeWidth="1"
              />
              <text
                x={padX - 6}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="var(--color-text-muted)"
              >
                {formatCurrency(maxFlow * ratio, currency, { compact: true })}
              </text>
            </g>
          );
        })}

        {trend.map((point, idx) => {
          const cx = padX + idx * groupW + groupW / 2;
          const incH = (point.totalIncome / maxFlow) * plotH;
          const recH = (point.recurringExpense / maxFlow) * plotH;
          const oneH = (point.oneTimeExpense / maxFlow) * plotH;
          const opacity = point.isFutureMonth ? 0.65 : 1;

          return (
            <g key={point.shortLabel} opacity={opacity}>
              <rect
                x={cx - barW - 2}
                y={padY + plotH - incH}
                width={barW}
                height={incH}
                rx="4"
                fill="var(--sp-emerald)"
              >
                <title>{`${point.shortLabel} Income: ${formatCurrency(point.totalIncome, currency)}`}</title>
              </rect>
              <rect
                x={cx + 2}
                y={padY + plotH - recH}
                width={barW}
                height={recH}
                rx="4"
                fill="var(--sp-violet)"
              >
                <title>{`${point.shortLabel} Subscriptions: ${formatCurrency(point.recurringExpense, currency)}`}</title>
              </rect>
              {oneH > 0 ? (
                <rect
                  x={cx + 2}
                  y={padY + plotH - recH - oneH}
                  width={barW}
                  height={oneH}
                  rx="4"
                  fill="var(--sp-orange)"
                >
                  <title>{`${point.shortLabel} One-Time: ${formatCurrency(point.oneTimeExpense, currency)}`}</title>
                </rect>
              ) : null}
              <text
                x={cx}
                y={height - 6}
                textAnchor="middle"
                fontSize="11"
                fontWeight={point.isCurrentMonth ? "700" : "500"}
                fill={point.isCurrentMonth ? "var(--color-text)" : "var(--color-text-muted)"}
              >
                {point.shortLabel}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="bdg-chart-legend">
        <span className="bdg-legend-item">
          <span className="bdg-legend-swatch" style={{ background: "var(--sp-emerald)" }} />
          Income
        </span>
        <span className="bdg-legend-item">
          <span className="bdg-legend-swatch" style={{ background: "var(--sp-violet)" }} />
          Subscriptions
        </span>
        <span className="bdg-legend-item">
          <span className="bdg-legend-swatch" style={{ background: "var(--sp-orange)" }} />
          One-Time Spend
        </span>
        <span className="bdg-muted">Faded bars indicate projected future months</span>
      </div>
    </div>
  );
}

export function WalletTrajectoryChart({ trend, currency }: PnlChartsProps) {
  const width = 680;
  const height = 180;
  const padX = 44;
  const padY = 22;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const balances = trend.map((p) => p.endBalance);
  const minVal = Math.min(0, ...balances);
  const maxVal = Math.max(100, ...balances);
  const span = Math.max(1, maxVal - minVal);

  const pts = trend.map((point, idx) => {
    const x =
      trend.length === 1
        ? padX + plotW / 2
        : padX + (idx / (trend.length - 1)) * plotW;
    const y = padY + plotH - ((point.endBalance - minVal) / span) * plotH;
    return { x, y, point };
  });

  const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");

  return (
    <div className="bdg-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label="Projected end-of-month wallet balance trajectory"
      >
        <line
          x1={padX}
          x2={width - padX}
          y1={padY + plotH - ((0 - minVal) / span) * plotH}
          y2={padY + plotH - ((0 - minVal) / span) * plotH}
          stroke="var(--color-border)"
          strokeDasharray="4 4"
        />
        <path
          d={pathD}
          fill="none"
          stroke="var(--sp-emerald)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {pts.map(({ x, y, point }) => (
          <g key={point.shortLabel}>
            <circle
              cx={x}
              cy={y}
              r={point.isCurrentMonth ? 5.5 : 4}
              fill={point.endBalance < 0 ? "var(--color-error)" : "var(--sp-emerald)"}
            >
              <title>{`${point.shortLabel}: ${formatCurrency(point.endBalance, currency)}`}</title>
            </circle>
            <text
              x={x}
              y={Math.max(12, y - 9)}
              textAnchor="middle"
              fontSize="10"
              fill="var(--color-text-secondary)"
            >
              {formatCurrency(point.endBalance, currency, { compact: true })}
            </text>
            <text
              x={x}
              y={height - 5}
              textAnchor="middle"
              fontSize="11"
              fill={point.isCurrentMonth ? "var(--color-text)" : "var(--color-text-muted)"}
            >
              {point.shortLabel}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
