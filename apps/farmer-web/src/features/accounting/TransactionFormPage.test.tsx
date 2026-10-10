import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TransactionFormPage } from './TransactionFormPage';

const mocks = vi.hoisted(() => ({
  farms: vi.fn(),
  fields: vi.fn(),
  cycles: vi.fn(),
  categories: vi.fn(),
  counterparties: vi.fn(),
  transaction: vi.fn(),
  save: vi.fn(),
  permission: vi.fn(),
}));
vi.mock('../farms/hooks', () => ({ useFarms: mocks.farms }));
vi.mock('../fields/hooks', () => ({ useFields: mocks.fields }));
vi.mock('../crops/hooks', () => ({ useCropCycles: mocks.cycles }));
vi.mock('../auth/use-profile', () => ({ usePermission: mocks.permission }));
vi.mock('./hooks', () => ({
  useFinancialCategories: mocks.categories,
  useCounterparties: mocks.counterparties,
  useFinancialTransaction: mocks.transaction,
  useSaveFinancialTransaction: mocks.save,
}));

describe('TransactionFormPage', () => {
  beforeEach(() => {
    mocks.permission.mockReturnValue(true);
    mocks.farms.mockReturnValue({
      data: { items: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Green Farm' }] },
    });
    mocks.fields.mockImplementation((_filters, farmId?: string) => ({
      data: {
        items: farmId ? [{ id: '22222222-2222-4222-8222-222222222222', name: 'North Field' }] : [],
      },
    }));
    mocks.cycles.mockImplementation((filters) => ({
      data: {
        items: filters.fieldId
          ? [{ id: '33333333-3333-4333-8333-333333333333', name: 'Wheat 2026-27' }]
          : [],
      },
    }));
    mocks.categories.mockReturnValue({
      data: [{ id: '44444444-4444-4444-8444-444444444444', name: 'Seeds' }],
    });
    mocks.counterparties.mockReturnValue({ data: [] });
    mocks.transaction.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    mocks.save.mockReturnValue({ mutate: vi.fn(), isPending: false, error: null });
  });

  it('filters fields by Farm and crop cycles by Field', () => {
    render(
      <MemoryRouter initialEntries={['/accounting/expenses/new']}>
        <Routes>
          <Route path="/accounting/expenses/new" element={<TransactionFormPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Farm'), {
      target: { value: '11111111-1111-4111-8111-111111111111' },
    });
    expect(mocks.fields).toHaveBeenLastCalledWith(
      expect.any(Object),
      '11111111-1111-4111-8111-111111111111',
    );
    expect(screen.getByRole('option', { name: 'North Field' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Field'), {
      target: { value: '22222222-2222-4222-8222-222222222222' },
    });
    expect(mocks.cycles).toHaveBeenLastCalledWith(
      expect.objectContaining({
        farmId: '11111111-1111-4111-8111-111111111111',
        fieldId: '22222222-2222-4222-8222-222222222222',
      }),
    );
    expect(screen.getByRole('option', { name: 'Wheat 2026-27' })).toBeInTheDocument();
  });

  it('uses Farm, Field and CropCycle context supplied by a detail view', () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/accounting/expenses/new?farmId=11111111-1111-4111-8111-111111111111&fieldId=22222222-2222-4222-8222-222222222222&cropCycleId=33333333-3333-4333-8333-333333333333',
        ]}
      >
        <Routes>
          <Route path="/accounting/expenses/new" element={<TransactionFormPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByLabelText('Farm')).toHaveValue('11111111-1111-4111-8111-111111111111');
    expect(screen.getByLabelText('Field')).toHaveValue('22222222-2222-4222-8222-222222222222');
    expect(screen.getByLabelText('Crop cycle')).toHaveValue('33333333-3333-4333-8333-333333333333');
  });
});
