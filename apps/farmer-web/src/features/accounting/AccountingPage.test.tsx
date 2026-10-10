import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountingPage } from './AccountingPage';

const mocks = vi.hoisted(() => ({
  summary: vi.fn(),
  transactions: vi.fn(),
  breakdown: vi.fn(),
  monthly: vi.fn(),
  permission: vi.fn(),
}));

vi.mock('./hooks', () => ({
  useAccountingSummary: mocks.summary,
  useFinancialTransactions: mocks.transactions,
  useExpenseBreakdown: mocks.breakdown,
  useMonthlyAccounting: mocks.monthly,
}));
vi.mock('../auth/use-profile', () => ({ usePermission: mocks.permission }));
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  BarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Bar: () => null,
  CartesianGrid: () => null,
  Legend: () => null,
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

describe('AccountingPage', () => {
  beforeEach(() => {
    mocks.permission.mockReturnValue(true);
    mocks.summary.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        currency: 'INR',
        grossIncome: '2000.00',
        totalExpenses: '800.00',
        netProfit: '1200.00',
        receivables: '500.00',
        payables: '300.00',
        receivedIncome: '1500.00',
        paidExpenses: '500.00',
        profitMargin: '60.00',
      },
    });
    mocks.transactions.mockReturnValue({
      data: {
        items: [
          {
            id: 'transaction-a',
            title: 'Mustard sale',
            type: 'INCOME',
            transactionDate: '2026-10-06T00:00:00.000Z',
            amount: '2000.00',
            currency: 'INR',
            farm: { id: 'farm-a', name: 'Green Farm' },
          },
        ],
      },
    });
    mocks.breakdown.mockReturnValue({
      data: [
        { categoryId: 'category-a', categoryName: 'Seeds', amount: '800.00', currency: 'INR' },
      ],
    });
    mocks.monthly.mockReturnValue({
      data: [{ month: '2026-10', income: '2000.00', expenses: '800.00' }],
    });
  });

  it('renders precise financial totals, outstanding amounts and recent transactions', () => {
    render(
      <MemoryRouter>
        <AccountingPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('₹2,000.00')).toBeInTheDocument();
    expect(screen.getAllByText('₹800.00')).toHaveLength(2);
    expect(screen.getByText('₹1,200.00')).toBeInTheDocument();
    expect(screen.getByText('60.00%')).toBeInTheDocument();
    expect(screen.getByText('Mustard sale')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /add expense/i })).toHaveAttribute(
      'href',
      '/accounting/expenses/new',
    );
  });

  it('hides create actions without accounting create permission', () => {
    mocks.permission.mockReturnValue(false);
    render(
      <MemoryRouter>
        <AccountingPage />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: /add expense/i })).not.toBeInTheDocument();
    expect(screen.getByText('Financial overview')).toBeInTheDocument();
  });

  it('shows useful empty states without fabricating chart or transaction data', () => {
    mocks.transactions.mockReturnValue({ data: { items: [] } });
    mocks.breakdown.mockReturnValue({ data: [] });
    mocks.monthly.mockReturnValue({ data: [] });
    render(<MemoryRouter><AccountingPage /></MemoryRouter>);
    expect(screen.getByText('Monthly performance will appear after transactions are recorded.')).toBeInTheDocument();
    expect(screen.getByText('No expenses have been recorded.')).toBeInTheDocument();
    expect(screen.getByText('No financial transactions have been recorded.')).toBeInTheDocument();
  });
});
