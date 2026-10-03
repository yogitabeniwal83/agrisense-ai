import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FieldsPage } from './FieldsPage';

const mocks = vi.hoisted(() => ({
  fields: vi.fn(),
  farms: vi.fn(),
  archive: vi.fn(),
  permission: vi.fn(),
}));

vi.mock('./hooks', () => ({
  useFields: mocks.fields,
  useArchiveField: mocks.archive,
}));
vi.mock('../farms/hooks', () => ({ useFarms: mocks.farms }));
vi.mock('../auth/use-profile', () => ({ usePermission: mocks.permission }));

describe('FieldsPage', () => {
  beforeEach(() => {
    mocks.permission.mockReturnValue(true);
    mocks.farms.mockReturnValue({ data: { items: [{ id: 'farm-id', name: 'Green Farm' }] } });
    mocks.archive.mockReturnValue({ mutate: vi.fn(), isPending: false, error: null });
    mocks.fields.mockReturnValue({
      isLoading: false,
      data: {
        items: ['ACTIVE', 'INACTIVE', 'ARCHIVED'].map((status, index) => ({
          id: `field-${index}`,
          farmId: 'farm-id',
          name: `${status} field`,
          area: '5',
          areaUnit: 'ACRE',
          soilType: 'LOAM',
          status,
          farm: { id: 'farm-id', name: 'Green Farm' },
        })),
      },
    });
  });

  it('keeps every shared field status badge compact and top-aligned', () => {
    render(
      <MemoryRouter>
        <FieldsPage />
      </MemoryRouter>,
    );

    for (const status of ['ACTIVE', 'INACTIVE', 'ARCHIVED']) {
      const badge = screen.getByText(status, { selector: 'span' });
      expect(badge).toHaveClass(
        'inline-flex',
        'rounded-full',
        'px-2.5',
        'py-1',
        'text-xs',
        'font-semibold',
      );
      expect(badge.parentElement).toHaveClass('flex', 'items-start', 'justify-between', 'gap-3');
    }
  });
});
