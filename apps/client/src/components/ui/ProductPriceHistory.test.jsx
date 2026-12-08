import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@mui/material";
import ProductPriceHistory from "./ProductPriceHistory";

const mockUseProductPriceHistory = vi.fn();

vi.mock("@/features/products/hooks/useProductQueries", () => ({
  useProductPriceHistory: (...args) => mockUseProductPriceHistory(...args),
}));

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }) => <div data-testid="chart-container">{children}</div>,
  LineChart: ({ children }) => <div data-testid="line-chart">{children}</div>,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  Line: () => null,
}));

const renderWithTheme = (ui) =>
  render(<ThemeProvider theme={createTheme()}>{ui}</ThemeProvider>);

describe("ProductPriceHistory", () => {
  it("shows empty message when no price changes have been recorded yet", () => {
    mockUseProductPriceHistory.mockReturnValue({
      isLoading: false,
      isError: false,
      data: { history: [], summary: { count: 0, discountStatus: "stable" } },
    });

    renderWithTheme(<ProductPriceHistory productId="p1" marketId="m1" />);
    expect(screen.getByText(/Сè уште нема забележани промени/i)).toBeTruthy();
  });

  it("renders a real discount badge, summary chips, and chart for >= 2 observations", () => {
    mockUseProductPriceHistory.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        history: [
          { price: 100, previousPrice: null, recordedAt: "2026-01-01T00:00:00Z" },
          { price: 80, previousPrice: 100, recordedAt: "2026-01-15T00:00:00Z" },
        ],
        summary: {
          count: 2,
          currentPrice: 80,
          minPrice: 80,
          maxPrice: 100,
          medianPrice: 90,
          previousPrice: 100,
          lastChange: -20,
          lastChangePercent: -20,
          discountStatus: "real-discount",
        },
      },
    });

    renderWithTheme(<ProductPriceHistory productId="p1" marketId="m1" />);
    expect(screen.getByText("Реален попуст (-20%)")).toBeTruthy();
    expect(screen.getByText("Мин: 80 ден.")).toBeTruthy();
    expect(screen.getByText("Медијана: 90 ден.")).toBeTruthy();
    expect(screen.getByText("Макс: 100 ден.")).toBeTruthy();
    expect(screen.getByTestId("line-chart")).toBeTruthy();
  });

  it("renders a suspicious discount badge when price was inflated shortly before a drop", () => {
    mockUseProductPriceHistory.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        history: [
          { price: 100, previousPrice: null, recordedAt: "2026-01-01T00:00:00Z" },
          { price: 130, previousPrice: 100, recordedAt: "2026-01-10T00:00:00Z" },
          { price: 100, previousPrice: 130, recordedAt: "2026-01-15T00:00:00Z" },
        ],
        summary: {
          count: 3,
          currentPrice: 100,
          minPrice: 100,
          maxPrice: 130,
          medianPrice: 100,
          previousPrice: 130,
          lastChange: -30,
          lastChangePercent: -23.1,
          discountStatus: "fake-discount",
        },
      },
    });

    renderWithTheme(<ProductPriceHistory productId="p1" marketId="m1" />);
    expect(screen.getByText("Сомнителен попуст (-23.1%)")).toBeTruthy();
  });

  it("shows single-observation caption instead of a chart when only 1 point exists", () => {
    mockUseProductPriceHistory.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        history: [{ price: 65, previousPrice: null, recordedAt: "2026-01-05T00:00:00Z" }],
        summary: {
          count: 1,
          currentPrice: 65,
          minPrice: 65,
          maxPrice: 65,
          medianPrice: 65,
          previousPrice: null,
          lastChange: 0,
          lastChangePercent: null,
          discountStatus: "stable",
        },
      },
    });

    renderWithTheme(<ProductPriceHistory productId="p1" marketId="m1" />);
    expect(screen.getByText(/Забележана е 1 цена/i)).toBeTruthy();
    expect(screen.queryByTestId("line-chart")).toBeNull();
  });
});
