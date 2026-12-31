import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DebtsView } from "./DebtsView";
import type { DebtPaymentRecord, DebtRecord } from "@/lib/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const DEBTS: DebtRecord[] = [
  {
    id: "d1",
    user_id: "u1",
    person: "Juan",
    amount: 800,
    direction: "they_owe_me",
    note: "Concert tickets",
    date: "2026-12-01",
    due_date: "2027-01-15",
    settled: false,
    applied_to_wallet: false,
    created_at: "2026-12-01T00:00:00Z",
  },
];

const PAYMENTS: DebtPaymentRecord[] = [];

describe("DebtsView", () => {
  it("expands a debt dropdown, fills 1/4 via quick button, and records partial payment", async () => {
    const onAddPayment = vi.fn().mockResolvedValue(undefined);
    render(
      <DebtsView
        loading={false}
        currency="PHP"
        debts={DEBTS}
        debtPayments={PAYMENTS}
        onAddDebt={vi.fn()}
        onAddPayment={onAddPayment}
        onDeletePayment={vi.fn()}
        onToggleSettled={vi.fn()}
        onDeleteDebt={vi.fn()}
        onSettleContact={vi.fn()}
      />
    );

    // First contact is auto-expanded; click the debt entry dropdown
    fireEvent.click(screen.getByRole("button", { name: /Concert tickets/i }));

    // Click 1/4 fraction button -> fills 200
    fireEvent.click(screen.getByRole("button", { name: /1\/4/i }));
    const amountInput = screen.getByLabelText("Payment amount for Concert tickets") as HTMLInputElement;
    expect(amountInput.value).toBe("200");

    // Submit payment
    fireEvent.click(screen.getByRole("button", { name: "Record Payment" }));
    expect(onAddPayment).toHaveBeenCalledWith(
      "d1",
      expect.objectContaining({
        amount: 200,
        adjustWallet: true,
      })
    );
  });
});
