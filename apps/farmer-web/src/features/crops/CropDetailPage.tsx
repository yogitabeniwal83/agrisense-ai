import type { CropCycle, CropStageDefinition } from '@agrisense/types';
import { CalendarDays, CheckCircle2, Circle, Plus, Sprout } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ApiError, FormField } from '../../components/common/FormField';
import { AreaDisplay, LoadingState, PageHeader, StatusBadge } from '../agriculture/components';
import { usePermission } from '../auth/use-profile';
import { AccountingSummaryCard } from '../accounting/AccountingSummaryCard';
import { MarketCycleCard } from '../market-prices/MarketCycleCard';
import { CropDiseaseCard } from '../disease-detection/CropDiseaseCard';
import {
  useAdvanceCropStage,
  useCreateCropActivity,
  useCropActivities,
  useCropCycle,
  useCropCycleAction,
  useCropCycleStages,
  useCropStageDefinitions,
} from './hooks';

export function CropDetailPage() {
  const { cropCycleId = '' } = useParams();
  const navigate = useNavigate();
  const { data: cycle, isLoading, isError } = useCropCycle(cropCycleId);
  const stages = useCropCycleStages(cropCycleId);
  const activities = useCropActivities(cropCycleId);
  const definitions = useCropStageDefinitions(cycle?.cropId);
  const actions = useCropCycleAction(cropCycleId);
  const addActivity = useCreateCropActivity(cropCycleId);
  const canUpdate = usePermission('crop_cycle.update');
  const canStage = usePermission('crop_stage.update');
  const canAddActivity = usePermission('crop_activity.create');
  const canArchive = usePermission('crop_cycle.delete');
  const canReadAccounting = usePermission('accounting.read');
  const canReadMarket = usePermission('market_intelligence.read');
  const [panel, setPanel] = useState<'stage' | 'harvest' | 'fail' | 'activity' | null>(null);
  const activityAllowed = canAddActivity && cycle?.status === 'ACTIVE';

  if (isLoading) return <LoadingState label="Loading crop cycle…" />;
  if (isError || !cycle) return <Navigate to="/crops" replace />;
  const currentSequence = cycle.currentStageDefinition?.sequence ?? 0;
  const nextStage = definitions.data?.find((stage) => stage.sequence > currentSequence);
  const terminal = ['HARVESTED', 'FAILED', 'CANCELLED'].includes(cycle.status);
  const error =
    actions.start.error ??
    actions.cancel.error ??
    actions.harvest.error ??
    actions.fail.error ??
    actions.archive.error ??
    addActivity.error;

  return (
    <div>
      <PageHeader
        title={cycle.name}
        description={`${cycle.crop.name}${cycle.cropVariety ? ` · ${cycle.cropVariety.name}` : ''} on ${cycle.field.name}`}
        action={<StatusBadge status={cycle.status} />}
      />
      <ApiError error={error} />
      <div className="mb-6 flex flex-wrap gap-2">
        {canUpdate && cycle.status === 'PLANNED' && (
          <button
            onClick={() => actions.start.mutate()}
            className="rounded-xl bg-emerald-800 px-4 py-2.5 font-semibold text-white"
          >
            Start crop
          </button>
        )}
        {canStage && cycle.status === 'ACTIVE' && cycle.currentStageDefinition && nextStage && (
          <button
            onClick={() => setPanel('stage')}
            className="rounded-xl border border-emerald-300 bg-white px-4 py-2.5 font-semibold text-emerald-800"
          >
            Advance to {nextStage.name}
          </button>
        )}
        {activityAllowed && (
          <button
            onClick={() => setPanel('activity')}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold"
          >
            Add activity
          </button>
        )}
        {canUpdate && cycle.status === 'ACTIVE' && (
          <>
            <button
              onClick={() => setPanel('harvest')}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold"
            >
              Mark harvested
            </button>
            <button
              onClick={() => setPanel('fail')}
              className="rounded-xl border border-rose-200 bg-white px-4 py-2.5 font-semibold text-rose-700"
            >
              Mark failed
            </button>
          </>
        )}
        {canUpdate && cycle.status === 'PLANNED' && (
          <button
            onClick={() => actions.cancel.mutate()}
            className="rounded-xl border border-rose-200 bg-white px-4 py-2.5 font-semibold text-rose-700"
          >
            Cancel crop
          </button>
        )}
        {canArchive && terminal && (
          <button
            onClick={() =>
              actions.archive.mutate(undefined, { onSuccess: () => void navigate('/crops') })
            }
            className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold"
          >
            Archive
          </button>
        )}
        {canReadAccounting && (
          <Link
            to={`/accounting/transactions?cropCycleId=${cycle.id}`}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold"
          >
            View finances
          </Link>
        )}
      </div>

      {panel === 'stage' && cycle.currentStageDefinition && nextStage && (
        <AdvanceStageForm
          cycleId={cropCycleId}
          currentStage={cycle.currentStageDefinition}
          currentStartedAt={
            stages.data?.find((stage) => !stage.endedAt)?.startedAt ??
            stages.data?.at(-1)?.startedAt
          }
          nextStage={nextStage}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'harvest' && <HarvestForm cycleId={cropCycleId} onClose={() => setPanel(null)} />}
      {panel === 'fail' && <FailForm cycleId={cropCycleId} onClose={() => setPanel(null)} />}
      {panel === 'activity' && activityAllowed && (
        <ActivityForm cycleId={cropCycleId} onClose={() => setPanel(null)} />
      )}

      {cycle.status === 'FAILED' && (
        <section className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 p-6">
          <h2 className="text-lg font-semibold text-rose-900">Failure details</h2>
          <dl className="mt-5 grid gap-4 sm:grid-cols-3">
            <Metric label="Failure date">{longDate(cycle.failedAt)}</Metric>
            <Metric label="Reason">{cycle.failureReason ?? 'Not provided'}</Metric>
            <Metric label="Notes">{cycle.failureNotes ?? 'Not provided'}</Metric>
          </dl>
        </section>
      )}

      {cycle.status === 'HARVESTED' && <HarvestDetails cycle={cycle} />}

      {canReadAccounting && (
        <div className="mb-6">
          <AccountingSummaryCard
            farmId={cycle.farmId}
            fieldId={cycle.fieldId}
            cropCycleId={cycle.id}
            title="Crop profitability"
          />
        </div>
      )}

      {canReadMarket && (
        <div className="mb-6">
          <MarketCycleCard cropCycleId={cycle.id} />
        </div>
      )}

      <div className="mb-6">
        <CropDiseaseCard cropCycleId={cycle.id} active={cycle.status === 'ACTIVE'} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Overview</h2>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2">
            <Metric label="Farm">
              <Link className="text-emerald-700" to={`/farms/${cycle.farm.id}`}>
                {cycle.farm.name}
              </Link>
            </Metric>
            <Metric label="Field">
              <Link className="text-emerald-700" to={`/fields/${cycle.field.id}`}>
                {cycle.field.name}
              </Link>
            </Metric>
            <Metric label="Season">
              {cycle.season} {cycle.seasonYear}
            </Metric>
            <Metric label="Cultivation area">
              <AreaDisplay value={cycle.cultivationArea} unit={cycle.areaUnit} />
            </Metric>
            <Metric label="Sowing date">{date(cycle.sowingDate)}</Metric>
            <Metric label="Expected harvest">{date(cycle.expectedHarvestDate)}</Metric>
            <Metric label={terminal ? 'Last recorded stage' : 'Current stage'}>
              {cycle.currentStageDefinition?.name ?? (terminal ? '—' : 'Not started')}
            </Metric>
            <Metric label="Expected yield">
              {yieldDisplay(cycle.expectedYield, cycle.expectedYieldUnit, 'Not specified')}
            </Metric>
          </dl>
          {cycle.notes && (
            <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">{cycle.notes}</p>
          )}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Lifecycle</h2>
            <span className="text-xs text-slate-400">
              {stages.data?.length ?? 0} stages recorded
            </span>
          </div>
          <div className="mt-6 space-y-0">
            {stages.data?.length ? (
              stages.data.map((stage, index) => (
                <div key={stage.id} className="relative flex gap-4 pb-7 last:pb-0">
                  {index < stages.data.length - 1 && (
                    <span className="absolute left-[11px] top-6 h-full w-px bg-emerald-200" />
                  )}
                  {stage.endedAt ? (
                    <CheckCircle2 className="z-10 text-emerald-600" size={23} />
                  ) : (
                    <Circle className="z-10 fill-emerald-100 text-emerald-700" size={23} />
                  )}
                  <div>
                    <p className="font-semibold">{stage.stageDefinition.name}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Started {date(stage.startedAt)}
                      {stage.endedAt ? ` · Ended ${date(stage.endedAt)}` : ' · Current'}
                    </p>
                    {stage.notes && <p className="mt-2 text-sm text-slate-600">{stage.notes}</p>}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-500">
                {cycle.status === 'PLANNED'
                  ? 'Lifecycle begins when the planned crop is started.'
                  : 'No lifecycle stages have been recorded yet.'}
              </p>
            )}
          </div>
        </section>
      </div>
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Activities</h2>
          <CalendarDays className="text-emerald-700" />
        </div>
        {activities.data?.items.length ? (
          <div className="mt-4 divide-y divide-slate-100">
            {activities.data.items.map((activity) => (
              <article key={activity.id} className="flex gap-4 py-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                  <Sprout size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">{activity.title}</h3>
                    <time className="text-xs text-slate-400">{date(activity.activityDate)}</time>
                  </div>
                  <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                    {activity.type.replaceAll('_', ' ')}
                  </p>
                  {activity.description && (
                    <p className="mt-2 text-sm text-slate-600">{activity.description}</p>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-500">No manual activities recorded yet.</p>
        )}
      </section>
    </div>
  );
}

function HarvestDetails({ cycle }: { cycle: CropCycle }) {
  const actualYield = numericValue(cycle.actualYield);
  const expectedYield = numericValue(cycle.expectedYield);
  const hasBothYields = actualYield !== null && expectedYield !== null;
  const unitsMatch =
    normalizeYieldUnit(cycle.actualYieldUnit) !== null &&
    normalizeYieldUnit(cycle.actualYieldUnit) === normalizeYieldUnit(cycle.expectedYieldUnit);
  const canCompare = hasBothYields && unitsMatch;
  const difference = canCompare ? actualYield - expectedYield : null;
  const achievement = canCompare && expectedYield > 0 ? (actualYield / expectedYield) * 100 : null;

  return (
    <section className="mb-6 rounded-2xl border border-amber-200 bg-amber-50/60 p-6">
      <h2 className="text-lg font-semibold text-amber-950">Harvest Details</h2>
      <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Actual harvest date">{longDate(cycle.actualHarvestDate)}</Metric>
        <Metric label="Actual yield">
          {yieldDisplay(cycle.actualYield, cycle.actualYieldUnit, 'Not recorded')}
        </Metric>
        <Metric label="Expected yield">
          {yieldDisplay(cycle.expectedYield, cycle.expectedYieldUnit, 'Not specified')}
        </Metric>
        {difference !== null && (
          <Metric label="Yield difference">
            {signedNumber(difference)} {displayYieldUnit(cycle.actualYieldUnit)}
          </Metric>
        )}
        {achievement !== null && (
          <Metric label="Yield achievement">{number(achievement, 1)}%</Metric>
        )}
      </dl>
      {hasBothYields && !unitsMatch && (
        <p className="mt-5 rounded-xl border border-amber-200 bg-white/70 px-4 py-3 text-sm text-amber-900">
          Yield comparison is unavailable because matching expected and actual units were not
          recorded.
        </p>
      )}
    </section>
  );
}

function AdvanceStageForm({
  cycleId,
  currentStage,
  currentStartedAt,
  nextStage,
  onClose,
}: {
  cycleId: string;
  currentStage: CropStageDefinition;
  currentStartedAt?: string;
  nextStage: CropStageDefinition;
  onClose: () => void;
}) {
  const advance = useAdvanceCropStage(cycleId);
  const currentStartDate = currentStartedAt?.slice(0, 10);
  const today = localDateValue();
  const [startedAt, setStartedAt] = useState(
    currentStartDate && currentStartDate > today ? currentStartDate : today,
  );
  const [notes, setNotes] = useState('');
  const [dateError, setDateError] = useState<string>();

  const submit = () => {
    if (!startedAt) {
      setDateError('Stage start date is required.');
      return;
    }
    if (currentStartDate && startedAt < currentStartDate) {
      setDateError('Stage start cannot be before the current stage start.');
      return;
    }
    setDateError(undefined);
    advance.mutate({ stageDefinitionId: nextStage.id, startedAt, notes }, { onSuccess: onClose });
  };

  return (
    <ActionPanel title="Advance crop stage" onClose={onClose} closeLabel="Cancel">
      <div className="rounded-xl border border-emerald-100 bg-white p-4">
        <p className="text-xs uppercase tracking-wide text-slate-400">Current stage</p>
        <p className="mt-1 font-semibold">{currentStage.name}</p>
      </div>
      <div className="rounded-xl border border-emerald-100 bg-white p-4">
        <p className="text-xs uppercase tracking-wide text-slate-400">Next stage</p>
        <p className="mt-1 font-semibold">{nextStage.name}</p>
      </div>
      <FormField
        label="Stage start date *"
        type="date"
        required
        min={currentStartDate}
        value={startedAt}
        error={dateError}
        onChange={(event) => {
          setStartedAt(event.target.value);
          setDateError(undefined);
        }}
      />
      <label className="block text-sm font-medium text-slate-700">
        <span>Notes</span>
        <textarea
          value={notes}
          maxLength={1000}
          onChange={(event) => setNotes(event.target.value)}
          className="mt-2 min-h-28 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-950 outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100"
        />
      </label>
      <div className="sm:col-span-2">
        <ApiError error={advance.error} />
      </div>
      <button
        type="button"
        disabled={advance.isPending}
        onClick={submit}
        className="rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60 sm:col-span-2"
      >
        {advance.isPending ? 'Advancing…' : 'Confirm advance'}
      </button>
    </ActionPanel>
  );
}

function HarvestForm({ cycleId, onClose }: { cycleId: string; onClose: () => void }) {
  const { harvest } = useCropCycleAction(cycleId);
  const [actualHarvestDate, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [actualYield, setYield] = useState('');
  const [actualYieldUnit, setUnit] = useState('QUINTAL');
  return (
    <ActionPanel title="Complete harvest" onClose={onClose}>
      <FormField
        label="Actual harvest date"
        type="date"
        value={actualHarvestDate}
        onChange={(event) => setDate(event.target.value)}
      />
      <FormField
        label="Actual yield"
        value={actualYield}
        onChange={(event) => setYield(event.target.value)}
      />
      <FormField
        label="Yield unit"
        value={actualYieldUnit}
        onChange={(event) => setUnit(event.target.value)}
      />
      <button
        onClick={() =>
          harvest.mutate(
            { actualHarvestDate, actualYield, actualYieldUnit, notes: '' },
            { onSuccess: onClose },
          )
        }
        className="rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white"
      >
        Save harvest
      </button>
    </ActionPanel>
  );
}
function FailForm({ cycleId, onClose }: { cycleId: string; onClose: () => void }) {
  const { fail } = useCropCycleAction(cycleId);
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [dateValue, setDate] = useState(new Date().toISOString().slice(0, 10));
  return (
    <ActionPanel title="Mark crop as failed" onClose={onClose}>
      <FormField
        label="Failure date"
        type="date"
        value={dateValue}
        onChange={(event) => setDate(event.target.value)}
      />
      <FormField
        label="Reason"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <FormField label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
      <button
        onClick={() => fail.mutate({ date: dateValue, reason, notes }, { onSuccess: onClose })}
        className="rounded-xl bg-rose-700 px-5 py-3 font-semibold text-white"
      >
        Record failure
      </button>
    </ActionPanel>
  );
}
function ActivityForm({ cycleId, onClose }: { cycleId: string; onClose: () => void }) {
  const create = useCreateCropActivity(cycleId);
  const activityTypes = [
    'LAND_PREPARATION',
    'SOWING',
    'TRANSPLANTING',
    'IRRIGATION',
    'FERTILIZER',
    'PESTICIDE',
    'HERBICIDE',
    'WEEDING',
    'INSPECTION',
    'HARVEST',
    'OTHER',
  ] as const;
  const [type, setType] = useState<(typeof activityTypes)[number]>('IRRIGATION');
  const [title, setTitle] = useState('');
  const [activityDate, setDate] = useState(new Date().toISOString().slice(0, 10));
  return (
    <ActionPanel title="Add manual activity" onClose={onClose}>
      <label className="block text-sm font-medium text-slate-700">
        Activity type
        <select
          value={type}
          onChange={(event) => setType(event.target.value as typeof type)}
          className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3"
        >
          {activityTypes.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <FormField label="Title" value={title} onChange={(event) => setTitle(event.target.value)} />
      <FormField
        label="Activity date"
        type="date"
        value={activityDate}
        onChange={(event) => setDate(event.target.value)}
      />
      <button
        onClick={() =>
          create.mutate(
            {
              type,
              title,
              activityDate,
              description: '',
              quantity: '',
              unit: '',
              cost: '',
              currency: 'INR',
            },
            { onSuccess: onClose },
          )
        }
        className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white"
      >
        <Plus size={17} /> Add activity
      </button>
    </ActionPanel>
  );
}
function ActionPanel({
  title,
  onClose,
  closeLabel = 'Close',
  children,
}: {
  title: string;
  onClose: () => void;
  closeLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <button onClick={onClose} className="text-sm text-slate-500">
          {closeLabel}
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function localDateValue(value = new Date()) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-1 font-semibold">{children}</dd>
    </div>
  );
}
function date(value?: string | null) {
  return value ? new Date(value).toLocaleDateString() : 'Not specified';
}

function longDate(value?: string | null) {
  return value
    ? new Intl.DateTimeFormat(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date(value))
    : 'Not provided';
}

function numericValue(value?: string | null) {
  if (value === null || value === undefined || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeYieldUnit(unit?: string | null) {
  const normalized = unit?.trim().toUpperCase();
  return normalized || null;
}

function displayYieldUnit(unit?: string | null) {
  const normalized = unit?.trim().replaceAll('_', ' ').toLowerCase();
  return normalized ? normalized.replace(/\b\w/g, (letter) => letter.toUpperCase()) : '';
}

function yieldDisplay(value: string | null, unit: string | null, fallback: string) {
  const numeric = numericValue(value);
  if (numeric === null) return fallback;
  const formattedUnit = displayYieldUnit(unit);
  return `${number(numeric)}${formattedUnit ? ` ${formattedUnit}` : ''}`;
}

function signedNumber(value: number) {
  return `${value > 0 ? '+' : ''}${number(value)}`;
}

function number(value: number, maximumFractionDigits = 4) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits }).format(value);
}
