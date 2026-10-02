import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CropFormPage } from './CropFormPage';

const ids = {
  farm: '11111111-1111-4111-8111-111111111111',
  field: '22222222-2222-4222-8222-222222222222',
  crop: '33333333-3333-4333-8333-333333333333',
};
const mocks = vi.hoisted(() => ({
  farms: vi.fn(),
  fields: vi.fn(),
  crops: vi.fn(),
  varieties: vi.fn(),
  create: vi.fn(),
}));
vi.mock('../farms/hooks', () => ({ useFarms: mocks.farms }));
vi.mock('../fields/hooks', () => ({ useFields: mocks.fields }));
vi.mock('./hooks', () => ({
  useCropMaster: mocks.crops,
  useCropVarieties: mocks.varieties,
  useCreateCropCycle: mocks.create,
}));

const createMutate = vi.fn();

describe('CropFormPage', () => {
  beforeEach(() => {
    createMutate.mockReset();
    mocks.farms.mockReturnValue({ data: { items: [{ id: ids.farm, name: 'Green Farm' }] } });
    mocks.fields.mockReturnValue({
      data: { items: [{ id: ids.field, name: 'North Field', area: '5', areaUnit: 'ACRE' }] },
    });
    mocks.crops.mockReturnValue({ data: { items: [{ id: ids.crop, name: 'Wheat' }] } });
    mocks.varieties.mockReturnValue({ data: [] });
    mocks.create.mockReturnValue({ mutate: createMutate, isPending: false, error: null });
  });

  it('loads fields from the selected farm and varieties from the selected crop', async () => {
    render(
      <MemoryRouter>
        <CropFormPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Farm'), { target: { value: ids.farm } });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    expect(await screen.findByLabelText('Field')).toBeInTheDocument();
    expect(mocks.fields).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'ACTIVE' }),
      ids.farm,
    );
    fireEvent.change(screen.getByLabelText('Field'), { target: { value: ids.field } });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    fireEvent.change(await screen.findByLabelText('Crop'), { target: { value: ids.crop } });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    await waitFor(() => expect(mocks.varieties).toHaveBeenLastCalledWith(ids.crop));
    expect(screen.getByLabelText('Variety (optional)')).toBeInTheDocument();
  });

  it('submits expected yield with a real unit value and shows it in review', async () => {
    render(
      <MemoryRouter>
        <CropFormPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Farm'), { target: { value: ids.farm } });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    fireEvent.change(await screen.findByLabelText('Field'), { target: { value: ids.field } });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    fireEvent.change(await screen.findByLabelText('Crop'), { target: { value: ids.crop } });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    await screen.findByLabelText('Variety (optional)');
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    fireEvent.change(await screen.findByLabelText('Cycle name'), {
      target: { value: 'Wheat 2026' },
    });
    fireEvent.change(screen.getByLabelText('Season year'), { target: { value: '2026-27' } });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    fireEvent.change(await screen.findByLabelText('Cultivation area'), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    fireEvent.change(await screen.findByLabelText('Sowing date'), {
      target: { value: '2026-11-10' },
    });
    fireEvent.change(screen.getByLabelText('Expected harvest date'), {
      target: { value: '2027-04-10' },
    });
    fireEvent.change(screen.getByLabelText('Expected yield (optional)'), {
      target: { value: '20' },
    });
    const unit = screen.getByLabelText('Yield unit');
    expect(unit).toHaveValue('QUINTAL');

    fireEvent.change(unit, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    expect(
      await screen.findByText('Yield unit is required when expected yield is provided'),
    ).toBeInTheDocument();
    fireEvent.change(unit, { target: { value: 'QUINTAL' } });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    expect(await screen.findByRole('heading', { name: 'Review' })).toBeInTheDocument();
    expect(screen.getByText('20 QUINTAL')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create crop cycle' }));
    await waitFor(() =>
      expect(createMutate).toHaveBeenCalledWith(
        expect.objectContaining({ expectedYield: '20', expectedYieldUnit: 'QUINTAL' }),
        expect.any(Object),
      ),
    );
  });
});
