import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CropDetailPage } from './CropDetailPage';

const mocks = vi.hoisted(() => ({
  cycle: vi.fn(),
  stages: vi.fn(),
  activities: vi.fn(),
  definitions: vi.fn(),
  actions: vi.fn(),
  advance: vi.fn(),
  createActivity: vi.fn(),
  permission: vi.fn(),
}));
vi.mock('./hooks', () => ({
  useCropCycle: mocks.cycle,
  useCropCycleStages: mocks.stages,
  useCropActivities: mocks.activities,
  useCropStageDefinitions: mocks.definitions,
  useCropCycleAction: mocks.actions,
  useAdvanceCropStage: mocks.advance,
  useCreateCropActivity: mocks.createActivity,
}));
vi.mock('../auth/use-profile', () => ({ usePermission: mocks.permission }));
vi.mock('../market-prices/MarketCycleCard', () => ({
  MarketCycleCard: () => <div data-testid="market-cycle-card" />,
}));
vi.mock('../accounting/AccountingSummaryCard', () => ({
  AccountingSummaryCard: () => <div>Crop profitability summary</div>,
}));
vi.mock('../disease-detection/CropDiseaseCard', () => ({
  CropDiseaseCard: () => <div data-testid="crop-disease-card" />,
}));

const mutate = vi.fn();
const failMutate = vi.fn();
const advanceMutate = vi.fn();
const actions = () => ({
  start: { mutate: vi.fn(), error: null },
  cancel: { mutate: vi.fn(), error: null },
  harvest: { mutate, error: null },
  fail: { mutate: failMutate, error: null },
  archive: { mutate: vi.fn(), error: null },
});

describe('CropDetailPage', () => {
  beforeEach(() => {
    mutate.mockReset();
    failMutate.mockReset();
    advanceMutate.mockReset();
    mocks.permission.mockReturnValue(true);
    mocks.cycle.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        id: 'cycle-id',
        cropId: 'crop-id',
        farmId: 'farm-id',
        fieldId: 'field-id',
        name: 'Wheat 2026',
        status: 'ACTIVE',
        season: 'RABI',
        seasonYear: '2026-27',
        sowingDate: '2026-11-10T00:00:00.000Z',
        expectedHarvestDate: '2027-04-10T00:00:00.000Z',
        cultivationArea: '5',
        areaUnit: 'ACRE',
        expectedYield: null,
        expectedYieldUnit: null,
        notes: null,
        crop: { id: 'crop-id', name: 'Wheat' },
        cropVariety: null,
        farm: { id: 'farm-id', name: 'Green Farm' },
        field: { id: 'field-id', name: 'North Field' },
        currentStageDefinition: { id: 'stage-1', name: 'Sowing', sequence: 1 },
      },
    });
    mocks.stages.mockReturnValue({
      data: [
        {
          id: 'history-1',
          startedAt: '2026-11-10T00:00:00.000Z',
          endedAt: null,
          notes: null,
          stageDefinition: { name: 'Sowing' },
        },
      ],
    });
    mocks.activities.mockReturnValue({ data: { items: [] } });
    mocks.definitions.mockReturnValue({
      data: [
        { id: 'stage-1', name: 'Sowing', sequence: 1 },
        { id: 'stage-2', name: 'Germination', sequence: 2 },
      ],
    });
    mocks.actions.mockImplementation(actions);
    mocks.advance.mockReturnValue({ mutate: advanceMutate, isPending: false, error: null });
    mocks.createActivity.mockReturnValue({ mutate, error: null });
  });

  it('opens an advance form with current and next stages before submitting', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: 'Lifecycle' })).toBeInTheDocument();
    expect(screen.getAllByText('Sowing')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Advance to Germination' }));
    expect(advanceMutate).not.toHaveBeenCalled();

    const panel = screen.getByRole('heading', { name: 'Advance crop stage' }).closest('section')!;
    expect(within(panel).getByText('Sowing')).toBeInTheDocument();
    expect(within(panel).getByText('Germination')).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText('Stage start date *'), {
      target: { value: '2026-11-20' },
    });
    fireEvent.change(within(panel).getByLabelText('Notes'), {
      target: { value: 'Healthy progression' },
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'Confirm advance' }));
    expect(advanceMutate).toHaveBeenCalledWith(
      {
        stageDefinitionId: 'stage-2',
        startedAt: '2026-11-20',
        notes: 'Healthy progression',
      },
      expect.any(Object),
    );
  });

  it('requires a stage start date and rejects dates before the current stage', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Advance to Germination' }));
    const panel = screen.getByRole('heading', { name: 'Advance crop stage' }).closest('section')!;
    const dateInput = within(panel).getByLabelText('Stage start date *');

    fireEvent.change(dateInput, { target: { value: '' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Confirm advance' }));
    expect(within(panel).getByText('Stage start date is required.')).toBeInTheDocument();
    expect(advanceMutate).not.toHaveBeenCalled();

    fireEvent.change(dateInput, { target: { value: '2026-11-09' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Confirm advance' }));
    expect(
      within(panel).getByText('Stage start cannot be before the current stage start.'),
    ).toBeInTheDocument();
    expect(advanceMutate).not.toHaveBeenCalled();
  });

  it('prevents double submission and shows API errors inside the advance form', () => {
    mocks.advance.mockReturnValue({
      mutate: advanceMutate,
      isPending: true,
      error: { response: { data: { message: 'Crop stages must advance in sequence' } } },
    });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Advance to Germination' }));
    const panel = screen.getByRole('heading', { name: 'Advance crop stage' }).closest('section')!;

    expect(within(panel).getByRole('button', { name: 'Advancing…' })).toBeDisabled();
    expect(within(panel).getByRole('alert')).toHaveTextContent(
      'Crop stages must advance in sequence',
    );
  });

  it('submits harvest and activity actions', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Mark harvested' }));
    fireEvent.change(screen.getByLabelText('Actual yield'), { target: { value: '22.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save harvest' }));
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ actualYield: '22.5', actualYieldUnit: 'QUINTAL' }),
      expect.any(Object),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Add activity' }).at(-1)!);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Irrigation round' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add activity' }).at(-1)!);
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'IRRIGATION', title: 'Irrigation round' }),
      expect.any(Object),
    );
  });

  it('shows Add activity for an active crop with crop_activity.create permission', () => {
    mocks.permission.mockImplementation(
      (permission: string) => permission === 'crop_activity.create',
    );

    renderPage();

    expect(screen.getByRole('button', { name: 'Add activity' })).toBeInTheDocument();
  });

  it('hides Add activity for an active crop without crop_activity.create permission', () => {
    mocks.permission.mockImplementation(
      (permission: string) => permission !== 'crop_activity.create',
    );

    renderPage();

    expect(screen.queryByRole('button', { name: 'Add activity' })).not.toBeInTheDocument();
  });

  it.each(['PLANNED', 'HARVESTED', 'FAILED', 'CANCELLED'])(
    'hides Add activity for a %s crop',
    (status) => {
      mockCycleStatus(status);

      renderPage();

      expect(screen.queryByRole('button', { name: 'Add activity' })).not.toBeInTheDocument();
    },
  );

  it('closes an open activity form when the crop is no longer active', () => {
    const view = renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Add activity' }));
    expect(screen.getByRole('heading', { name: 'Add manual activity' })).toBeInTheDocument();

    mockCycleStatus('HARVESTED');
    view.rerender(cropDetailRoute());

    expect(screen.queryByRole('heading', { name: 'Add manual activity' })).not.toBeInTheDocument();
  });

  it('hides lifecycle mutations without update permissions', () => {
    mocks.permission.mockReturnValue(false);
    renderPage();
    expect(screen.queryByRole('button', { name: /advance to/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark harvested' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add activity' })).not.toBeInTheDocument();
  });

  it('shows an active-specific empty lifecycle state when no stages exist', () => {
    mocks.cycle.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        ...mocks.cycle().data,
        currentStageDefinition: null,
      },
    });
    mocks.stages.mockReturnValue({ data: [] });

    renderPage();

    expect(screen.getByText('No lifecycle stages have been recorded yet.')).toBeInTheDocument();
    expect(
      screen.queryByText('Lifecycle begins when the planned crop is started.'),
    ).not.toBeInTheDocument();
  });

  it('renders persisted failure details and hides terminal actions', () => {
    mocks.cycle.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        ...mocks.cycle().data,
        status: 'FAILED',
        failedAt: '2026-09-29T00:00:00.000Z',
        failureReason: 'Pest attack',
        failureNotes: 'Severe pest infestation damaged the crop.',
        currentStageDefinition: { id: 'stage-1', name: 'Nursery', sequence: 1 },
      },
    });
    mocks.stages.mockReturnValue({
      data: [
        {
          id: 'history-1',
          startedAt: '2026-09-01T00:00:00.000Z',
          endedAt: '2026-09-29T00:00:00.000Z',
          notes: null,
          stageDefinition: { name: 'Nursery' },
        },
      ],
    });

    renderPage();

    expect(screen.getByRole('heading', { name: 'Failure details' })).toBeInTheDocument();
    expect(screen.getByText(/(?:29.*Sep|Sep.*29).*2026/)).toBeInTheDocument();
    expect(screen.getByText('Pest attack')).toBeInTheDocument();
    expect(screen.getByText('Severe pest infestation damaged the crop.')).toBeInTheDocument();
    expect(screen.getByText('Last recorded stage')).toBeInTheDocument();
    expect(screen.getAllByText('Nursery')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Add activity' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark harvested' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark failed' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument();
  });

  it('renders persisted harvest details and calculations after remount', () => {
    mockHarvestedCycle({
      actualHarvestDate: '2026-09-29T00:00:00.000Z',
      actualYield: '18',
      actualYieldUnit: 'QUINTAL',
      expectedYield: '20',
      expectedYieldUnit: 'quintal',
    });

    const firstView = renderPage();
    let card = screen.getByRole('heading', { name: 'Harvest Details' }).closest('section')!;
    expect(within(card).getByText(/(?:29.*Sep|Sep.*29).*2026/)).toBeInTheDocument();
    expect(within(card).getByText('18 Quintal')).toBeInTheDocument();
    expect(within(card).getByText('20 Quintal')).toBeInTheDocument();
    expect(within(card).getByText('-2 Quintal')).toBeInTheDocument();
    expect(within(card).getByText('90%')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /advance to/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add activity' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark harvested' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark failed' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument();

    firstView.unmount();
    renderPage();
    card = screen.getByRole('heading', { name: 'Harvest Details' }).closest('section')!;
    expect(within(card).getByText('18 Quintal')).toBeInTheDocument();
    expect(within(card).getByText('-2 Quintal')).toBeInTheDocument();
  });

  it('handles missing and zero expected yields without misleading percentages', () => {
    mockHarvestedCycle({
      actualHarvestDate: '2026-09-29T00:00:00.000Z',
      actualYield: '18',
      actualYieldUnit: 'QUINTAL',
      expectedYield: null,
      expectedYieldUnit: null,
    });
    const missingExpected = renderPage();
    let card = screen.getByRole('heading', { name: 'Harvest Details' }).closest('section')!;
    expect(within(card).getByText('Not specified')).toBeInTheDocument();
    expect(within(card).queryByText('Yield difference')).not.toBeInTheDocument();
    expect(within(card).queryByText('Yield achievement')).not.toBeInTheDocument();

    missingExpected.unmount();
    mockHarvestedCycle({
      actualHarvestDate: '2026-09-29T00:00:00.000Z',
      actualYield: '18',
      actualYieldUnit: 'QUINTAL',
      expectedYield: '0',
      expectedYieldUnit: 'QUINTAL',
    });
    renderPage();
    card = screen.getByRole('heading', { name: 'Harvest Details' }).closest('section')!;
    expect(within(card).getByText('+18 Quintal')).toBeInTheDocument();
    expect(within(card).queryByText('Yield achievement')).not.toBeInTheDocument();
    expect(within(card).queryByText(/Infinity|NaN/)).not.toBeInTheDocument();
  });

  it('handles a missing actual yield without calculating a comparison', () => {
    mockHarvestedCycle({
      actualHarvestDate: '2026-09-29T00:00:00.000Z',
      actualYield: null,
      actualYieldUnit: null,
      expectedYield: '20',
      expectedYieldUnit: 'QUINTAL',
    });

    renderPage();
    const card = screen.getByRole('heading', { name: 'Harvest Details' }).closest('section')!;
    expect(within(card).getByText('Not recorded')).toBeInTheDocument();
    expect(within(card).getByText('20 Quintal')).toBeInTheDocument();
    expect(within(card).queryByText('Yield difference')).not.toBeInTheDocument();
    expect(within(card).queryByText('Yield achievement')).not.toBeInTheDocument();
  });

  it('does not compare harvest yields recorded in different units', () => {
    mockHarvestedCycle({
      actualHarvestDate: '2026-09-29T00:00:00.000Z',
      actualYield: '18',
      actualYieldUnit: 'QUINTAL',
      expectedYield: '2000',
      expectedYieldUnit: 'KG',
    });

    renderPage();
    const card = screen.getByRole('heading', { name: 'Harvest Details' }).closest('section')!;
    expect(within(card).getByText('18 Quintal')).toBeInTheDocument();
    expect(within(card).getByText('2,000 Kg')).toBeInTheDocument();
    expect(within(card).queryByText('Yield difference')).not.toBeInTheDocument();
    expect(within(card).queryByText('Yield achievement')).not.toBeInTheDocument();
    expect(
      within(card).getByText(
        'Yield comparison is unavailable because matching expected and actual units were not recorded.',
      ),
    ).toBeInTheDocument();
  });

  it('does not guess a unit for historical expected yield records', () => {
    mockHarvestedCycle({
      actualHarvestDate: '2026-12-12T00:00:00.000Z',
      actualYield: '15',
      actualYieldUnit: 'QUINTAL',
      expectedYield: '20',
      expectedYieldUnit: null,
    });

    renderPage();
    const card = screen.getByRole('heading', { name: 'Harvest Details' }).closest('section')!;
    expect(within(card).getByText('15 Quintal')).toBeInTheDocument();
    expect(within(card).getByText('20')).toBeInTheDocument();
    expect(within(card).queryByText('Yield difference')).not.toBeInTheDocument();
    expect(within(card).queryByText('Yield achievement')).not.toBeInTheDocument();
    expect(
      within(card).getByText(
        'Yield comparison is unavailable because matching expected and actual units were not recorded.',
      ),
    ).toBeInTheDocument();
  });

  it('submits failure notes with the failure date and reason', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Mark failed' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Pest attack' } });
    fireEvent.change(screen.getByLabelText('Notes'), {
      target: { value: 'Severe pest infestation damaged the crop.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Record failure' }));

    expect(failMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: 'Pest attack',
        notes: 'Severe pest infestation damaged the crop.',
      }),
      expect.any(Object),
    );
  });
});

function mockHarvestedCycle(overrides: Record<string, unknown>) {
  const active = mocks.cycle().data;
  mocks.cycle.mockReturnValue({
    isLoading: false,
    isError: false,
    data: {
      ...active,
      status: 'HARVESTED',
      currentStageDefinition: { id: 'stage-final', name: 'Harvest', sequence: 8 },
      ...overrides,
    },
  });
  mocks.stages.mockReturnValue({
    data: [
      {
        id: 'history-final',
        startedAt: '2026-09-20T00:00:00.000Z',
        endedAt: overrides.actualHarvestDate,
        notes: null,
        stageDefinition: { name: 'Harvest' },
      },
    ],
  });
}

function mockCycleStatus(status: string) {
  const cycle = mocks.cycle().data;
  mocks.cycle.mockReturnValue({
    isLoading: false,
    isError: false,
    data: { ...cycle, status },
  });
}

function renderPage() {
  return render(cropDetailRoute());
}

function cropDetailRoute() {
  return (
    <MemoryRouter initialEntries={['/crops/cycle-id']}>
      <Routes>
        <Route path="/crops/:cropCycleId" element={<CropDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
}
