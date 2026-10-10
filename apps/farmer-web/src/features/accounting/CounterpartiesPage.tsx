import { zodResolver } from '@hookform/resolvers/zod';
import type { Counterparty } from '@agrisense/types';
import { counterpartySchema, type CounterpartyInput } from '@agrisense/validation';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { ApiError, FormField } from '../../components/common/FormField';
import { usePermission } from '../auth/use-profile';
import { useCounterparties, useDeleteCounterparty, useSaveCounterparty } from './hooks';

export function CounterpartiesPage() {
  const counterparties = useCounterparties();
  const remove = useDeleteCounterparty();
  const [editing, setEditing] = useState<Counterparty | null>();
  const canCreate = usePermission('accounting.counterparty.create');
  const canUpdate = usePermission('accounting.counterparty.update');
  const canDelete = usePermission('accounting.counterparty.delete');

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/accounting" className="text-sm font-semibold text-emerald-700">
            ← Accounting
          </Link>
          <h1 className="mt-3 text-3xl font-semibold">Vendors and customers</h1>
          <p className="mt-2 text-slate-500">
            Manage the people and businesses connected to transactions.
          </p>
        </div>
        {canCreate && (
          <button
            onClick={() => setEditing(null)}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 font-semibold text-white"
          >
            <Plus size={17} /> Add counterparty
          </button>
        )}
      </div>
      <div className="mt-6">
        <ApiError error={remove.error} />
      </div>
      <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {counterparties.isLoading ? (
          <p className="text-slate-500">Loading counterparties…</p>
        ) : counterparties.data?.length ? (
          counterparties.data.map((item) => (
            <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold">{item.name}</h2>
                  <span className="mt-2 inline-block rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold">
                    {item.type}
                  </span>
                </div>
                <div className="flex gap-2">
                  {canUpdate && (
                    <button aria-label={`Edit ${item.name}`} onClick={() => setEditing(item)}>
                      <Pencil size={17} />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      aria-label={`Archive ${item.name}`}
                      className="text-rose-700"
                      onClick={() =>
                        window.confirm(`Archive ${item.name}?`) && remove.mutate(item.id)
                      }
                    >
                      <Trash2 size={17} />
                    </button>
                  )}
                </div>
              </div>
              <dl className="mt-5 space-y-2 text-sm">
                <Row label="Email" value={item.email ?? '—'} />
                <Row label="Phone" value={item.phone ?? '—'} />
                <Row
                  label="Tax identifier"
                  value={item.hasTaxIdentifier ? 'Stored securely' : 'Not stored'}
                />
              </dl>
            </article>
          ))
        ) : (
          <p className="text-slate-500">No vendors or customers have been added.</p>
        )}
      </section>
      {editing !== undefined && (
        <CounterpartyDialog item={editing} onClose={() => setEditing(undefined)} />
      )}
    </div>
  );
}

function CounterpartyDialog({ item, onClose }: { item: Counterparty | null; onClose: () => void }) {
  const save = useSaveCounterparty(item?.id);
  const form = useForm<CounterpartyInput>({
    resolver: zodResolver(counterpartySchema),
    defaultValues: {
      type: 'VENDOR',
      name: '',
      email: '',
      phone: '',
      address: '',
      taxIdentifier: '',
      notes: '',
    },
  });
  useEffect(() => {
    if (item)
      form.reset({
        type: item.type,
        name: item.name,
        email: item.email ?? '',
        phone: item.phone ?? '',
        address: item.address ?? '',
        taxIdentifier: '',
        notes: item.notes ?? '',
      });
  }, [form, item]);
  const submit = form.handleSubmit((input) => save.mutate(input, { onSuccess: onClose }));
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/50 p-4">
      <form onSubmit={submit} className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">{item ? 'Edit' : 'Add'} counterparty</h2>
          <button type="button" aria-label="Close" onClick={onClose}>
            <X />
          </button>
        </div>
        <div className="mt-4">
          <ApiError error={save.error} />
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Select
            label="Type"
            error={form.formState.errors.type?.message}
            {...form.register('type')}
          >
            <option>VENDOR</option>
            <option>CUSTOMER</option>
            <option>BOTH</option>
            <option>OTHER</option>
          </Select>
          <FormField
            label="Name"
            error={form.formState.errors.name?.message}
            {...form.register('name')}
          />
          <FormField
            label="Email"
            type="email"
            error={form.formState.errors.email?.message}
            {...form.register('email')}
          />
          <FormField
            label="Phone"
            error={form.formState.errors.phone?.message}
            {...form.register('phone')}
          />
          <FormField
            label="Tax identifier"
            autoComplete="off"
            error={form.formState.errors.taxIdentifier?.message}
            placeholder={item?.hasTaxIdentifier ? 'Leave blank to keep existing value' : undefined}
            {...form.register('taxIdentifier')}
          />
          <label className="text-sm font-medium text-slate-700 sm:col-span-2">
            Address
            <textarea
              className="mt-2 min-h-20 w-full rounded-xl border border-slate-200 px-4 py-3"
              {...form.register('address')}
            />
          </label>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2.5 font-semibold"
          >
            Cancel
          </button>
          <button
            disabled={save.isPending}
            className="rounded-xl bg-emerald-800 px-4 py-2.5 font-semibold text-white disabled:opacity-50"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className="truncate font-medium">{value}</dd>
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
    <label className="text-sm font-medium text-slate-700">
      <span>{label}</span>
      <select
        {...props}
        className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3"
      >
        {children}
      </select>
      {error && <span className="mt-1 block text-xs text-rose-600">{error}</span>}
    </label>
  );
}
