import { Download, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { usePermission } from '../auth/use-profile';
import { formatMoney } from './currency';
import { downloadAccountingExport, useFinancialTransactions } from './hooks';

export function TransactionsPage() {
  const [searchParams] = useSearchParams();
  const [type, setType] = useState<'' | 'EXPENSE' | 'INCOME'>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const transactions = useFinancialTransactions({
    page,
    limit: 20,
    type: type || undefined,
    search: search || undefined,
    farmId: searchParams.get('farmId') ?? undefined,
    fieldId: searchParams.get('fieldId') ?? undefined,
    cropCycleId: searchParams.get('cropCycleId') ?? undefined,
  });
  const canCreate = usePermission('accounting.transaction.create');
  const canExport = usePermission('accounting.export');

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/accounting" className="text-sm font-semibold text-emerald-700">
            ← Accounting
          </Link>
          <h1 className="mt-3 text-3xl font-semibold">Transactions</h1>
          <p className="mt-2 text-slate-500">Search, filter and review farm income and expenses.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canExport && (
            <button
              type="button"
              onClick={() => void downloadAccountingExport()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold"
            >
              <Download size={17} /> Export CSV
            </button>
          )}
          {canCreate && (
            <Link
              to="/accounting/expenses/new"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 font-semibold text-white"
            >
              <Plus size={17} /> Add expense
            </Link>
          )}
        </div>
      </div>

      <section className="mt-7 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap gap-3">
          <label className="relative min-w-60 flex-1">
            <Search className="absolute left-3 top-3.5 text-slate-400" size={17} />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search title or reference"
              className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-4 outline-none focus:border-emerald-600"
            />
          </label>
          <select
            value={type}
            onChange={(event) => {
              setType(event.target.value as typeof type);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3"
          >
            <option value="">All types</option>
            <option value="EXPENSE">Expenses</option>
            <option value="INCOME">Income</option>
          </select>
        </div>
      </section>

      <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {transactions.isLoading ? (
          <p className="p-6 text-slate-500">Loading transactions…</p>
        ) : transactions.isError ? (
          <p role="alert" className="p-6 text-rose-700">
            Transactions could not be loaded.
          </p>
        ) : transactions.data?.items.length ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Transaction</th>
                  <th className="px-5 py-3">Scope</th>
                  <th className="px-5 py-3">Payment</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.data.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-5 py-4 text-slate-500">
                      {new Date(item.transactionDate).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-4">
                      <Link
                        to={`/accounting/transactions/${item.id}`}
                        className="font-semibold text-emerald-800"
                      >
                        {item.title}
                      </Link>
                      <p className="mt-1 text-xs text-slate-500">
                        {item.type} ·{' '}
                        {(item.expenseCategory ?? item.incomeCategory)?.name ?? 'Uncategorized'}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {item.cropCycle?.name ??
                        item.field?.name ??
                        item.farm?.name ??
                        'Organization-wide'}
                    </td>
                    <td className="px-5 py-4">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold">
                        {item.paymentStatus.replaceAll('_', ' ')}
                      </span>
                    </td>
                    <td
                      className={`whitespace-nowrap px-5 py-4 text-right font-semibold ${item.type === 'INCOME' ? 'text-emerald-700' : 'text-rose-700'}`}
                    >
                      {item.type === 'INCOME' ? '+' : '-'}
                      {formatMoney(item.amount, item.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-6 text-slate-500">No transactions match these filters.</p>
        )}
        {transactions.data && transactions.data.pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4 text-sm">
            <button
              disabled={page === 1}
              onClick={() => setPage((value) => value - 1)}
              className="font-semibold disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-slate-500">
              Page {page} of {transactions.data.pagination.totalPages}
            </span>
            <button
              disabled={page === transactions.data.pagination.totalPages}
              onClick={() => setPage((value) => value + 1)}
              className="font-semibold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
