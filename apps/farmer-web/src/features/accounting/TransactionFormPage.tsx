import { zodResolver } from '@hookform/resolvers/zod';
import { financialTransactionSchema, type FinancialTransactionInput } from '@agrisense/validation';
import { useEffect } from 'react';
import { type Resolver, useForm } from 'react-hook-form';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { ApiError, FormField } from '../../components/common/FormField';
import { usePermission } from '../auth/use-profile';
import { useCropCycles } from '../crops/hooks';
import { useFarms } from '../farms/hooks';
import { useFields } from '../fields/hooks';
import {
  useCounterparties,
  useFinancialCategories,
  useFinancialTransaction,
  useSaveFinancialTransaction,
} from './hooks';

const today = new Date().toISOString().slice(0, 10);

export function TransactionFormPage() {
  const { transactionId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const existing = useFinancialTransaction(transactionId);
  const inferredType = location.pathname.includes('/income/') ? 'INCOME' : 'EXPENSE';
  const type = existing.data?.type ?? inferredType;
  const save = useSaveFinancialTransaction(type, transactionId);
  const canCreate = usePermission('accounting.transaction.create');
  const canUpdate = usePermission('accounting.transaction.update');
  const form = useForm<FinancialTransactionInput>({
    resolver: zodResolver(financialTransactionSchema) as Resolver<FinancialTransactionInput>,
    defaultValues: {
      farmId: searchParams.get('farmId') ?? '',
      fieldId: searchParams.get('fieldId') ?? '',
      cropCycleId: searchParams.get('cropCycleId') ?? '',
      expenseCategoryId: '',
      incomeCategoryId: '',
      counterpartyId: '',
      transactionDate: today,
      amount: '',
      paidAmount: '0',
      currency: 'INR',
      paymentMethod: 'CASH',
      title: '',
      description: '',
      notes: '',
      referenceNumber: '',
    },
  });
  const farmId = form.watch('farmId');
  const fieldId = form.watch('fieldId');
  const farms = useFarms({ limit: 100 });
  const fields = useFields({ limit: 100 }, farmId || undefined);
  const cycles = useCropCycles({
    limit: 100,
    farmId: farmId || undefined,
    fieldId: fieldId || undefined,
  });
  const categories = useFinancialCategories(type === 'EXPENSE' ? 'expenses' : 'income');
  const counterparties = useCounterparties();

  useEffect(() => {
    if (!existing.data) return;
    const item = existing.data;
    form.reset({
      farmId: item.farmId ?? '',
      fieldId: item.fieldId ?? '',
      cropCycleId: item.cropCycleId ?? '',
      expenseCategoryId: item.expenseCategoryId ?? '',
      incomeCategoryId: item.incomeCategoryId ?? '',
      counterpartyId: item.counterpartyId ?? '',
      transactionDate: item.transactionDate.slice(0, 10),
      amount: item.amount,
      paidAmount: item.paidAmount,
      currency: item.currency,
      paymentMethod: item.paymentMethod,
      title: item.title,
      description: item.description ?? '',
      notes: item.notes ?? '',
      referenceNumber: item.referenceNumber ?? '',
    });
  }, [existing.data, form]);

  if ((!transactionId && !canCreate) || (transactionId && !canUpdate))
    return <Navigate to="/accounting" replace />;
  if (transactionId && existing.isLoading)
    return <p className="text-slate-500">Loading transaction…</p>;
  if (transactionId && existing.isError) return <Navigate to="/accounting/transactions" replace />;

  const submit = form.handleSubmit((input) => {
    const normalized = Object.fromEntries(
      Object.entries(input).map(([key, value]) => [key, value === '' ? undefined : value]),
    ) as FinancialTransactionInput;
    save.mutate(normalized, {
      onSuccess: (item) => void navigate(`/accounting/transactions/${item.id}`),
    });
  });

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/accounting/transactions" className="text-sm font-semibold text-emerald-700">
        ← Transactions
      </Link>
      <h1 className="mt-3 text-3xl font-semibold">
        {transactionId ? 'Edit' : 'Add'} {type === 'EXPENSE' ? 'expense' : 'income'}
      </h1>
      <p className="mt-2 text-slate-500">
        Amounts are stored exactly and linked to the selected farm context.
      </p>
      <form
        onSubmit={submit}
        className="mt-7 space-y-7 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8"
      >
        <ApiError error={save.error} />
        <section>
          <h2 className="font-semibold">Transaction details</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <FormField
              label="Title"
              error={form.formState.errors.title?.message}
              {...form.register('title')}
            />
            <FormField
              label="Transaction date"
              type="date"
              error={form.formState.errors.transactionDate?.message}
              {...form.register('transactionDate')}
            />
            <FormField
              label="Amount"
              inputMode="decimal"
              error={form.formState.errors.amount?.message}
              {...form.register('amount')}
            />
            <FormField
              label="Paid / received amount"
              inputMode="decimal"
              error={form.formState.errors.paidAmount?.message}
              {...form.register('paidAmount')}
            />
            <Select
              label="Currency"
              error={form.formState.errors.currency?.message}
              {...form.register('currency')}
            >
              <option value="INR">INR</option>
            </Select>
            <Select
              label="Payment method"
              error={form.formState.errors.paymentMethod?.message}
              {...form.register('paymentMethod')}
            >
              {['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'CREDIT', 'OTHER'].map(
                (method) => (
                  <option key={method} value={method}>
                    {method.replaceAll('_', ' ')}
                  </option>
                ),
              )}
            </Select>
            <Select
              label={`${type === 'EXPENSE' ? 'Expense' : 'Income'} category`}
              error={
                type === 'EXPENSE'
                  ? form.formState.errors.expenseCategoryId?.message
                  : form.formState.errors.incomeCategoryId?.message
              }
              {...form.register(type === 'EXPENSE' ? 'expenseCategoryId' : 'incomeCategoryId')}
            >
              <option value="">Select a category</option>
              {categories.data?.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
            <Select
              label="Vendor / customer"
              error={form.formState.errors.counterpartyId?.message}
              {...form.register('counterpartyId')}
            >
              <option value="">No counterparty</option>
              {counterparties.data?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
            <FormField
              label="Reference number"
              error={form.formState.errors.referenceNumber?.message}
              {...form.register('referenceNumber')}
            />
          </div>
        </section>

        <section className="border-t border-slate-100 pt-6">
          <h2 className="font-semibold">Farm context</h2>
          <p className="mt-1 text-sm text-slate-500">
            Optional. Selecting a crop cycle automatically gives reports the complete farm and field
            relationship.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Select
              label="Farm"
              error={form.formState.errors.farmId?.message}
              {...form.register('farmId', {
                onChange: () => {
                  form.setValue('fieldId', '');
                  form.setValue('cropCycleId', '');
                },
              })}
            >
              <option value="">Organization-wide</option>
              {farms.data?.items.map((farm) => (
                <option key={farm.id} value={farm.id}>
                  {farm.name}
                </option>
              ))}
            </Select>
            <Select
              label="Field"
              error={form.formState.errors.fieldId?.message}
              disabled={!farmId}
              {...form.register('fieldId', { onChange: () => form.setValue('cropCycleId', '') })}
            >
              <option value="">No field</option>
              {fields.data?.items.map((field) => (
                <option key={field.id} value={field.id}>
                  {field.name}
                </option>
              ))}
            </Select>
            <Select
              label="Crop cycle"
              error={form.formState.errors.cropCycleId?.message}
              disabled={!farmId}
              {...form.register('cropCycleId')}
            >
              <option value="">No crop cycle</option>
              {cycles.data?.items.map((cycle) => (
                <option key={cycle.id} value={cycle.id}>
                  {cycle.name}
                </option>
              ))}
            </Select>
          </div>
        </section>

        <section className="grid gap-4 border-t border-slate-100 pt-6 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">
            Description
            <textarea
              className="mt-2 min-h-28 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-emerald-600"
              {...form.register('description')}
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Internal notes
            <textarea
              className="mt-2 min-h-28 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-emerald-600"
              {...form.register('notes')}
            />
          </label>
        </section>

        <div className="flex justify-end gap-3 border-t border-slate-100 pt-5">
          <Link
            to="/accounting/transactions"
            className="rounded-xl border border-slate-300 px-5 py-3 font-semibold"
          >
            Cancel
          </Link>
          <button
            disabled={save.isPending}
            className="rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white disabled:opacity-50"
          >
            {save.isPending ? 'Saving…' : 'Save transaction'}
          </button>
        </div>
      </form>
    </div>
  );
}

function Select({
  label,
  error,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string }) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      <span>{label}</span>
      <select
        {...props}
        className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none focus:border-emerald-600 disabled:bg-slate-100"
      >
        {children}
      </select>
      {error && <span className="mt-1 block text-xs text-rose-600">{error}</span>}
    </label>
  );
}
