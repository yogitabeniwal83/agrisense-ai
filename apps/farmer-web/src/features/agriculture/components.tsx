import type { AreaUnit, CropCycleStatus, FarmStatus, FieldStatus } from '@agrisense/types';
import type { ReactNode } from 'react';
import { AlertTriangle, Inbox, X } from 'lucide-react';

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-slate-500">{description}</p>
      </div>
      {action}
    </header>
  );
}
export function AreaDisplay({
  value,
  unit,
  className = '',
}: {
  value: string;
  unit: AreaUnit;
  className?: string;
}) {
  const formatted = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(
    Number(value),
  );
  return (
    <span className={className}>
      {formatted} {unit === 'ACRE' ? 'acres' : 'hectares'}
    </span>
  );
}
export function StatusBadge({ status }: { status: FarmStatus | FieldStatus | CropCycleStatus }) {
  const tone =
    status === 'ACTIVE'
      ? 'bg-emerald-100 text-emerald-800'
      : status === 'INACTIVE' || status === 'PLANNED'
        ? 'bg-amber-100 text-amber-800'
        : status === 'FAILED' || status === 'CANCELLED'
          ? 'bg-rose-100 text-rose-800'
          : 'bg-slate-200 text-slate-700';
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>
      {status}
    </span>
  );
}
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
      <Inbox className="mx-auto text-emerald-700" size={38} />
      <h2 className="mt-4 text-lg font-semibold">{title}</h2>
      <p className="mx-auto mt-2 max-w-xl text-sm text-slate-500">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="grid min-h-48 place-items-center rounded-2xl border border-slate-200 bg-white">
      <div className="text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-700" />
        <p className="mt-3 text-sm text-slate-500">{label}</p>
      </div>
    </div>
  );
}
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Archive',
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-rose-100 text-rose-700">
            <AlertTriangle size={20} />
          </span>
          <button aria-label="Close" onClick={onCancel}>
            <X />
          </button>
        </div>
        <h2 id="confirm-title" className="mt-5 text-xl font-semibold">
          {title}
        </h2>
        <p className="mt-2 text-sm text-slate-600">{description}</p>
        <div className="mt-6 flex justify-end gap-3">
          <button className="rounded-xl border border-slate-300 px-4 py-2" onClick={onCancel}>
            Cancel
          </button>
          <button
            disabled={busy}
            className="rounded-xl bg-rose-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
            onClick={onConfirm}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
export function SelectField({
  label,
  error,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      <span>{label}</span>
      <select
        {...props}
        className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100"
      >
        {children}
      </select>
      {error && <span className="mt-1 block text-xs text-rose-600">{error}</span>}
    </label>
  );
}
export function TextAreaField({
  label,
  error,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string }) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      <span>{label}</span>
      <textarea
        {...props}
        className="mt-2 min-h-28 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100"
      />
      {error && <span className="mt-1 block text-xs text-rose-600">{error}</span>}
    </label>
  );
}

export function friendlyError(error: unknown) {
  const response =
    typeof error === 'object' && error && 'response' in error
      ? (error as { response?: { data?: { code?: string; message?: string } } }).response?.data
      : undefined;
  const messages: Record<string, string> = {
    FARM_AREA_BELOW_ALLOCATED_FIELDS: 'Farm area cannot be smaller than its active fields.',
    FIELD_AREA_EXCEEDS_FARM: 'This field is larger than the remaining farm area.',
    FARM_HAS_ACTIVE_FIELDS: 'Archive active fields before archiving this farm.',
    FARM_CODE_EXISTS: 'That farm code is already in use.',
    FIELD_CODE_EXISTS: 'That field code is already in use on this farm.',
  };
  return (
    (response?.code && messages[response.code]) ||
    response?.message ||
    'Something went wrong. Please try again.'
  );
}
