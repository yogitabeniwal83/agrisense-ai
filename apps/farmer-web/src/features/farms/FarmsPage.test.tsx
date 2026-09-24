import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FarmsPage } from './FarmsPage';

const mocks = vi.hoisted(() => ({ farms: vi.fn(), permission: vi.fn(), archive: vi.fn() }));
vi.mock('./hooks', () => ({ useFarms: mocks.farms, useArchiveFarm: mocks.archive }));
vi.mock('../auth/use-profile', () => ({ usePermission: mocks.permission }));

describe('FarmsPage', () => {
  beforeEach(() => {
    mocks.farms.mockReturnValue({
      isLoading: false,
      data: { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } },
    });
    mocks.permission.mockImplementation((permission: string) => permission === 'farm.create');
    mocks.archive.mockReturnValue({ isPending: false, error: null, mutate: vi.fn() });
  });

  it('shows an actionable farm empty state for authorized users', () => {
    render(
      <MemoryRouter>
        <FarmsPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'No farms added yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add your first farm' })).toHaveAttribute(
      'href',
      '/farms/new',
    );
  });

  it('hides create actions without farm.create', () => {
    mocks.permission.mockReturnValue(false);
    render(
      <MemoryRouter>
        <FarmsPage />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: /Add Farm/i })).not.toBeInTheDocument();
  });
});
