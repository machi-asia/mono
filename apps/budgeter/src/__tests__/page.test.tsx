import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";

const refreshMock = vi.fn();
const openRoseMock = vi.fn();
let capturedOnTurnComplete: (() => void) | undefined;

vi.mock("@mono/rose", () => ({
  RoseChatModalProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useRoseChatModal: () => ({ isOpen: false, open: openRoseMock, close: vi.fn(), streamingPreview: null, setStreamingPreview: vi.fn() }),
  RoseChatModalFloatingButton: ({ ariaLabel }: { ariaLabel?: string }) => (
    <button type="button" aria-label={ariaLabel} onClick={openRoseMock}>
      Rose FAB
    </button>
  ),
  RoseChatModal: ({ onTurnComplete }: { onTurnComplete?: () => void }) => {
    capturedOnTurnComplete = onTurnComplete;
    return null;
  },
}));

vi.mock("@mono/auth", () => ({
  AuthNavbar: ({ brand, links, actions }: { brand: React.ReactNode; links: Array<{ label: string; onClick?: () => void }>; actions: React.ReactNode }) => (
    <nav>
      <div>{brand}</div>
      <div>
        {links.map((l) => (
          <button key={l.label} type="button" onClick={() => l.onClick?.()}>
            {l.label}
          </button>
        ))}
      </div>
      <div>{actions}</div>
    </nav>
  ),
  useAuth: () => ({
    user: { id: "u1", is_anonymous: true },
    session: { access_token: "tok" },
    isLoading: false,
  }),
}));

vi.mock("@/hooks/useBudgeter", () => ({
  useBudgeter: () => ({
    user: { id: "u1", is_anonymous: true },
    loading: false,
    error: null,
    wallet: { user_id: "u1", current_balance: 10000, currency: "PHP", created_at: "", updated_at: "" },
    labels: [
      { id: "l1", user_id: "u1", name: "Streaming", icon: "Tv", color: "violet", kind: "expense", created_at: "" },
    ],
    recurringItems: [
      {
        id: "r1",
        user_id: "u1",
        title: "YouTube Premium",
        amount: 300,
        type: "expense",
        cadence: "monthly",
        day_of_month: 2,
        second_day_of_month: null,
        day_of_week: null,
        month_of_year: null,
        start_date: "2026-01-02",
        end_date: null,
        active: true,
        label_id: "l1",
        icon_override: null,
        note: "",
        created_at: "",
        updated_at: "",
      },
    ],
    transactions: [],
    skips: [],
    debts: [],
    debtPayments: [],
    refresh: refreshMock,
    updateWallet: vi.fn(),
    createLabel: vi.fn(),
    updateLabel: vi.fn(),
    deleteLabel: vi.fn(),
    createRecurring: vi.fn(),
    updateRecurring: vi.fn(),
    deleteRecurring: vi.fn(),
    toggleSkipOccurrence: vi.fn(),
    createTransaction: vi.fn(),
    updateTransaction: vi.fn(),
    deleteTransaction: vi.fn(),
    createDebt: vi.fn(),
    updateDebt: vi.fn(),
    deleteDebt: vi.fn(),
    addDebtPayment: vi.fn(),
    deleteDebtPayment: vi.fn(),
    settleContactDebts: vi.fn(),
  }),
}));

describe("Budgeter HomePage workspace", () => {
  it("switches tabs via the navbar across Calendar, Reports, Subscriptions, and Transactions", () => {
    render(<HomePage />);
    expect(screen.getByRole("grid", { name: "Wallet forecast calendar" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reports" }));
    expect(screen.getByText("Reports & Monthly PnL")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Subscriptions" }));
    expect(screen.getByText("Subscriptions & Recurring Cashflow")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Transactions" }));
    expect(screen.getByText("One-Time Transactions & Labels")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Debts" }));
    expect(screen.getByText("Debts & Partial Payments")).toBeInTheDocument();
  });

  it("mounts Rose AI assistant and refreshes budget data after a completed turn", () => {
    refreshMock.mockClear();
    render(<HomePage />);
    fireEvent.click(screen.getByRole("button", { name: "Ask Rose AI" }));
    expect(openRoseMock).toHaveBeenCalled();

    expect(capturedOnTurnComplete).toBeDefined();
    capturedOnTurnComplete?.();
    expect(refreshMock).toHaveBeenCalled();
  });
});
