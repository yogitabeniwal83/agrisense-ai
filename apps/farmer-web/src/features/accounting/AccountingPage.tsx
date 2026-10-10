import { ArrowDownRight, ArrowUpRight, Landmark, Plus, ReceiptText, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { usePermission } from '../auth/use-profile';
import { formatMoney } from './currency';
import {
  useAccountingSummary,
  useExpenseBreakdown,
  useFinancialTransactions,
  useMonthlyAccounting,
} from './hooks';

export function AccountingPage() {
  const summary = useAccountingSummary();
  const recent = useFinancialTransactions({ limit: 6 });
  const breakdown = useExpenseBreakdown();
  const monthly = useMonthlyAccounting();
  const canCreate = usePermission('accounting.transaction.create');

  if (summary.isLoading) return <State message="Loading accounting overview…" />;
  if (summary.isError || !summary.data)
    return <State message="Accounting information could not be loaded." error />;

  const data = summary.data;
  const chartData = (monthly.data ?? []).map((row) => ({
    month: row.month,
    Income: Number(row.income),
    Expenses: Number(row.expenses),
  }));

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-700">
            Farm accounting
          </p>
          <h1 className="mt-2 text-3xl font-semibold">Financial overview</h1>
          <p className="mt-2 text-slate-500">
            Track farm costs, income, outstanding payments and profitability.
          </p>
        </div>
        {canCreate && (
          <div className="flex flex-wrap gap-2">
            <ActionLink to="/accounting/expenses/new" label="Add expense" icon={ArrowDownRight} />
            <ActionLink to="/accounting/income/new" label="Add income" icon={ArrowUpRight} />
          </div>
        )}
      </div>

      <section className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Gross income"
          value={formatMoney(data.grossIncome, data.currency)}
          tone="emerald"
        />
        <MetricCard
          label="Total expenses"
          value={formatMoney(data.totalExpenses, data.currency)}
          tone="rose"
        />
        <MetricCard
          label="Net profit"
          value={formatMoney(data.netProfit, data.currency)}
          tone={Number(data.netProfit) >= 0 ? 'emerald' : 'rose'}
        />
        <MetricCard
          label="Profit margin"
          value={data.profitMargin === null ? 'Not available' : `${data.profitMargin}%`}
          tone="slate"
        />
      </section>

      <section className="mt-6 grid gap-4 sm:grid-cols-2">
        <OutstandingCard
          title="Receivables"
          amount={data.receivables}
          currencyCode={data.currency}
          description="Income recorded but not yet received"
        />
        <OutstandingCard
          title="Payables"
          amount={data.payables}
          currencyCode={data.currency}
          description="Expenses recorded but not yet paid"
        />
      </section>

      <section className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <article className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">Monthly performance</h2>
              <p className="mt-1 text-sm text-slate-500">
                Income and expenses for the selected currency.
              </p>
            </div>
            <Landmark className="text-emerald-700" size={22} />
          </div>
          {chartData.length ? (
            <div className="mt-5 h-72" aria-label="Monthly accounting chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(value) => formatMoney(String(value), data.currency)} />
                  <Legend />
                  <Bar dataKey="Income" fill="#047857" radius={[5, 5, 0, 0]} />
                  <Bar dataKey="Expenses" fill="#e11d48" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty message="Monthly performance will appear after transactions are recorded." />
          )}
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Expense categories</h2>
          <div className="mt-5 space-y-4">
            {breakdown.data?.length ? (
              breakdown.data.slice(0, 6).map((item) => {
                const total = Math.max(Number(data.totalExpenses), 1);
                const percent = Math.min(100, (Number(item.amount) / total) * 100);
                return (
                  <div key={item.categoryId}>
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="font-medium">{item.categoryName}</span>
                      <span>{formatMoney(item.amount, item.currency)}</span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-amber-500"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                );
              })
            ) : (
              <Empty message="No expenses have been recorded." />
            )}
          </div>
        </article>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Recent transactions</h2>
            <p className="mt-1 text-sm text-slate-500">Latest income and expense entries.</p>
          </div>
          <div className="flex gap-4 text-sm font-semibold text-emerald-700">
            <Link to="/accounting/transactions">View all</Link>
            <Link to="/accounting/counterparties" className="inline-flex items-center gap-1">
              <Users size={15} /> Counterparties
            </Link>
          </div>
        </div>
        {recent.data?.items.length ? (
          <div className="mt-5 divide-y divide-slate-100">
            {recent.data.items.map((transaction) => (
              <Link
                key={transaction.id}
                to={`/accounting/transactions/${transaction.id}`}
                className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${transaction.type === 'INCOME' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}
                  >
                    <ReceiptText size={18} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{transaction.title}</p>
                    <p className="mt-1 text-sm text-slate-500">
                      {new Date(transaction.transactionDate).toLocaleDateString()} ·{' '}
                      {transaction.farm?.name ?? 'Organization-wide'}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 font-semibold ${transaction.type === 'INCOME' ? 'text-emerald-700' : 'text-rose-700'}`}
                >
                  {transaction.type === 'INCOME' ? '+' : '-'}
                  {formatMoney(transaction.amount, transaction.currency)}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <Empty message="No financial transactions have been recorded." />
        )}
      </section>
    </div>
  );
}

function ActionLink({ to, label, icon: Icon }: { to: string; label: string; icon: typeof Plus }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 font-semibold text-white"
    >
      <Icon size={17} />
      {label}
    </Link>
  );
}
function MetricCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'emerald' | 'rose' | 'slate';
}) {
  const colors =
    tone === 'emerald' ? 'text-emerald-700' : tone === 'rose' ? 'text-rose-700' : 'text-slate-800';
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`mt-3 text-2xl font-semibold ${colors}`}>{value}</p>
    </article>
  );
}
function OutstandingCard({
  title,
  amount,
  currencyCode,
  description,
}: {
  title: string;
  amount: string;
  currencyCode: string;
  description: string;
}) {
  return (
    <article className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <p className="text-sm font-semibold text-amber-900">{title}</p>
      <p className="mt-2 text-2xl font-semibold text-amber-950">
        {formatMoney(amount, currencyCode)}
      </p>
      <p className="mt-1 text-sm text-amber-800">{description}</p>
    </article>
  );
}
function Empty({ message }: { message: string }) {
  return <p className="mt-5 rounded-xl bg-slate-50 p-5 text-sm text-slate-500">{message}</p>;
}
function State({ message, error = false }: { message: string; error?: boolean }) {
  return (
    <div
      className={`rounded-2xl border p-6 ${error ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-slate-200 bg-white text-slate-500'}`}
    >
      {message}
    </div>
  );
}
