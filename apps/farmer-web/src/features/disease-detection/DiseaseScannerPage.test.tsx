import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DiseaseScannerPage } from './DiseaseScannerPage';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  history: vi.fn(),
  cycles: vi.fn(),
  farms: vi.fn(),
  fields: vi.fn(),
  permission: vi.fn(),
}));

vi.mock('./hooks', () => ({
  useCreateDiseaseDetection: mocks.create,
  useDiseaseDetections: mocks.history,
}));
vi.mock('../crops/hooks', () => ({ useCropCycles: mocks.cycles }));
vi.mock('../farms/hooks', () => ({ useFarms: mocks.farms }));
vi.mock('../fields/hooks', () => ({ useFields: mocks.fields }));
vi.mock('../auth/use-profile', () => ({ usePermission: mocks.permission }));

Object.defineProperty(URL, 'createObjectURL', {
  configurable: true,
  value: vi.fn(() => 'blob:leaf-preview'),
});
Object.defineProperty(URL, 'revokeObjectURL', {
  configurable: true,
  value: vi.fn(),
});

describe('DiseaseScannerPage', () => {
  const reset = vi.fn();

  beforeEach(() => {
    reset.mockReset();
    mocks.permission.mockReturnValue(true);
    mocks.farms.mockReturnValue({ data: { items: [{ id: 'farm-1', name: 'Test Farm' }] } });
    mocks.fields.mockReturnValue({ data: { items: [{ id: 'field-1', name: 'Test Field' }] } });
    mocks.cycles.mockReturnValue({
      data: {
        items: [
          {
            id: 'cycle-wheat',
            name: 'Wheat 2026',
            crop: { id: 'wheat', code: 'WHEAT', name: 'Wheat' },
            field: { id: 'field-1', name: 'Test Field' },
          },
          {
            id: 'cycle-tomato',
            name: 'Tomato 2026',
            crop: { id: 'tomato', code: 'TOMATO', name: 'Tomato' },
            field: { id: 'field-1', name: 'Test Field' },
          },
        ],
      },
    });
    mocks.create.mockReturnValue({
      data: undefined,
      error: { response: { data: { message: 'Wheat is not supported' } } },
      isPending: false,
      mutate: vi.fn(),
      reset,
    });
    mocks.history.mockReturnValue({ isLoading: false, data: { items: [] } });
  });

  it('resets stale mutation feedback when the crop cycle changes', () => {
    render(
      <MemoryRouter initialEntries={['/disease-scanner?cropCycleId=cycle-wheat']}>
        <DiseaseScannerPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Wheat is not supported');

    fireEvent.change(screen.getByRole('combobox', { name: 'Active crop cycle' }), {
      target: { value: 'cycle-tomato' },
    });

    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('resets stale mutation feedback when the farm or field changes', () => {
    render(
      <MemoryRouter initialEntries={['/disease-scanner?cropCycleId=cycle-wheat']}>
        <DiseaseScannerPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByRole('combobox', { name: 'Farm (optional filter)' }), {
      target: { value: 'farm-1' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Field (optional filter)' }), {
      target: { value: 'field-1' },
    });

    expect(reset).toHaveBeenCalledTimes(2);
  });

  it('resets stale mutation feedback when a new image is selected', () => {
    render(
      <MemoryRouter initialEntries={['/disease-scanner?cropCycleId=cycle-wheat']}>
        <DiseaseScannerPage />
      </MemoryRouter>,
    );

    const image = new File(['leaf'], 'leaf.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText(/Take or choose a leaf photo/i), {
      target: { files: [image] },
    });

    expect(reset).toHaveBeenCalledTimes(1);
  });
});
