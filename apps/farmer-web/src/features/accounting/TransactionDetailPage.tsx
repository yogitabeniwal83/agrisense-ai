import { Download, Edit3, Paperclip, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../components/common/FormField';
import { usePermission } from '../auth/use-profile';
import { formatMoney } from './currency';
import {
  downloadAttachment,
  useAttachmentActions,
  useDeleteFinancialTransaction,
  useFinancialTransaction,
} from './hooks';

export function TransactionDetailPage() {
  const { transactionId = '' } = useParams();
  const navigate = useNavigate();
  const transaction = useFinancialTransaction(transactionId);
  const archive = useDeleteFinancialTransaction();
  const attachments = useAttachmentActions(transactionId);
  const fileInput = useRef<HTMLInputElement>(null);
  const [attachmentType, setAttachmentType] = useState<'RECEIPT' | 'INVOICE' | 'BILL' | 'OTHER'>(
    'RECEIPT',
  );
  const canUpdate = usePermission('accounting.transaction.update');
  const canDelete = usePermission('accounting.transaction.delete');

  if (transaction.isLoading) return <p className="text-slate-500">Loading transaction…</p>;
  if (transaction.isError || !transaction.data)
    return <Navigate to="/accounting/transactions" replace />;
  const item = transaction.data;

  const uploadFile = async (file?: File) => {
    if (!file) return;
    const contentBase64 = await fileToBase64(file);
    attachments.upload.mutate({
      type: attachmentType,
      originalName: file.name,
      mimeType: file.type,
      contentBase64,
    });
    if (fileInput.current) fileInput.current.value = '';
  };

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/accounting/transactions" className="text-sm font-semibold text-emerald-700">
            ← Transactions
          </Link>
          <div className="mt-3 flex items-center gap-3">
            <h1 className="text-3xl font-semibold">{item.title}</h1>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${item.type === 'INCOME' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}
            >
              {item.type}
            </span>
          </div>
          <p className="mt-2 text-slate-500">
            {new Date(item.transactionDate).toLocaleDateString()} ·{' '}
            {item.source === 'CROP_ACTIVITY' ? 'Recorded from crop activity' : 'Manual entry'}
          </p>
        </div>
        <div className="flex gap-2">
          {canUpdate && (
            <Link
              to={`/accounting/transactions/${item.id}/edit`}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold"
            >
              <Edit3 size={17} /> Edit
            </Link>
          )}
          {canDelete && (
            <button
              onClick={() =>
                window.confirm('Archive this transaction?') &&
                archive.mutate(item.id, {
                  onSuccess: () => void navigate('/accounting/transactions'),
                })
              }
              className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2.5 font-semibold text-rose-700"
            >
              <Trash2 size={17} /> Archive
            </button>
          )}
        </div>
      </div>
      <div className="mt-6">
        <ApiError error={archive.error ?? attachments.upload.error ?? attachments.remove.error} />
      </div>

      <section className="mt-6 grid gap-5 md:grid-cols-3">
        <Amount label="Total amount" value={formatMoney(item.amount, item.currency)} />
        <Amount
          label={item.type === 'INCOME' ? 'Received' : 'Paid'}
          value={formatMoney(item.paidAmount, item.currency)}
        />
        <Amount label="Outstanding" value={formatMoney(item.outstanding, item.currency)} />
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Transaction information</h2>
          <dl className="mt-5 space-y-3 text-sm">
            <Row
              label="Category"
              value={(item.expenseCategory ?? item.incomeCategory)?.name ?? 'Not specified'}
            />
            <Row label="Payment method" value={item.paymentMethod.replaceAll('_', ' ')} />
            <Row label="Payment status" value={item.paymentStatus.replaceAll('_', ' ')} />
            <Row label="Reference" value={item.referenceNumber ?? 'Not specified'} />
            <Row label="Counterparty" value={item.counterparty?.name ?? 'Not specified'} />
          </dl>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Farm context</h2>
          <dl className="mt-5 space-y-3 text-sm">
            <Row label="Farm" value={item.farm?.name ?? 'Organization-wide'} />
            <Row label="Field" value={item.field?.name ?? 'Not specified'} />
            <Row label="Crop cycle" value={item.cropCycle?.name ?? 'Not specified'} />
            <Row label="Crop" value={item.cropCycle?.crop.name ?? 'Not specified'} />
          </dl>
        </article>
      </section>

      {(item.description || item.notes) && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Notes</h2>
          {item.description && <p className="mt-4 text-slate-700">{item.description}</p>}
          {item.notes && <p className="mt-3 text-sm text-slate-500">{item.notes}</p>}
        </section>
      )}

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Attachments</h2>
            <p className="mt-1 text-sm text-slate-500">
              Receipts, invoices and bills. PDF, PNG or JPEG up to 5 MB.
            </p>
          </div>
          {canUpdate && (
            <div className="flex gap-2">
              <select
                value={attachmentType}
                onChange={(event) => setAttachmentType(event.target.value as typeof attachmentType)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option>RECEIPT</option>
                <option>INVOICE</option>
                <option>BILL</option>
                <option>OTHER</option>
              </select>
              <input
                ref={fileInput}
                type="file"
                accept="application/pdf,image/png,image/jpeg"
                className="hidden"
                onChange={(event) => void uploadFile(event.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={attachments.upload.isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                <Upload size={16} /> Upload
              </button>
            </div>
          )}
        </div>
        {item.attachments.length ? (
          <div className="mt-5 divide-y divide-slate-100">
            {item.attachments.map((file) => (
              <div key={file.id} className="flex items-center justify-between gap-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Paperclip size={17} className="shrink-0 text-slate-400" />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{file.originalName}</p>
                    <p className="text-xs text-slate-500">
                      {file.type} · {(file.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => void downloadAttachment(file.id, file.originalName)}
                    aria-label={`Download ${file.originalName}`}
                  >
                    <Download size={17} />
                  </button>
                  {canUpdate && (
                    <button
                      onClick={() => attachments.remove.mutate(file.id)}
                      className="text-rose-700"
                      aria-label={`Delete ${file.originalName}`}
                    >
                      <Trash2 size={17} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-5 text-sm text-slate-500">No attachments uploaded.</p>
        )}
      </section>
    </div>
  );
}

function Amount({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
    </article>
  );
}
function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(file);
  });
}
