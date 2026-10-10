import { Link } from 'react-router-dom';
import { usePermission } from '../auth/use-profile';
import { formatMoney } from './currency';
import { useAccountingSummary } from './hooks';

export function AccountingSummaryCard({
  farmId,
  fieldId,
  cropCycleId,
  title = 'Financial summary',
}: {
  farmId?: string;
  fieldId?: string;
  cropCycleId?: string;
  title?: string;
}) {
  const filters = { farmId, fieldId, cropCycleId };
  const summary = useAccountingSummary(filters);
  const canCreate = usePermission('accounting.transaction.create');
  const params = new URLSearchParams(
    Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])),
  ).toString();
  const suffix = params ? `?${params}` : '';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-slate-500">
            Income and expenses recorded for this scope.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-sm font-semibold text-emerald-700">
          <Link to={`/accounting/transactions${suffix}`}>View transactions</Link>
          {canCreate && <Link to={`/accounting/expenses/new${suffix}`}>Add expense</Link>}
          {canCreate && <Link to={`/accounting/income/new${suffix}`}>Add income</Link>}
        </div>
      </div>
      {summary.isLoading ? (
        <p className="mt-5 text-sm text-slate-500">Loading financial summary…</p>
      ) : summary.data ? (
        <dl className="mt-5 grid gap-3 sm:grid-cols-3">
          <Metric
            label="Income"
            value={formatMoney(summary.data.grossIncome, summary.data.currency)}
          />
          <Metric
            label="Expenses"
            value={formatMoney(summary.data.totalExpenses, summary.data.currency)}
          />
          <Metric
            label="Profit / loss"
            value={formatMoney(summary.data.netProfit, summary.data.currency)}
          />
        </dl>
      ) : (
        <p role="alert" className="mt-5 text-sm text-rose-700">
          Financial summary could not be loaded.
        </p>
      )}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-4">
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-2 font-semibold">{value}</dd>
    </div>
  );
}
