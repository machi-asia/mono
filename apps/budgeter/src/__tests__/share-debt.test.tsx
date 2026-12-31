import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ShareDebtPage from "@/app/share/debt/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () =>
    new URLSearchParams({
      person: "Juan",
      amount: "750",
      total: "1000",
      paid: "250",
      direction: "they_owe_me",
      items: "1",
      currency: "PHP",
    }),
}));

vi.mock("@mono/auth", () => ({
  AuthNavbar: ({ brand }: { brand: React.ReactNode }) => <nav>{brand}</nav>,
}));

describe("ShareDebtPage", () => {
  it("renders remaining balance and partial payment progress from query params", () => {
    render(<ShareDebtPage />);
    expect(screen.getByText("Settlement Statement")).toBeInTheDocument();
    expect(screen.getByText("Juan owes")).toBeInTheDocument();
    expect(screen.getByText("₱750.00")).toBeInTheDocument();
    expect(screen.getByText(/Paid ₱250\.00 of ₱1,000\.00/i)).toBeInTheDocument();
    expect(screen.getByText("25%")).toBeInTheDocument();
  });
});
