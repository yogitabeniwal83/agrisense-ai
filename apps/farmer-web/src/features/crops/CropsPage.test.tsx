import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CropsPage } from './CropsPage';

const mocks = vi.hoisted(() => ({ cycles: vi.fn(), permission: vi.fn() }));
vi.mock('./hooks', () => ({ useCropCycles: mocks.cycles }));
vi.mock('../auth/use-profile', () => ({ usePermission: mocks.permission }));

describe('CropsPage', () => {
  beforeEach(() => {
    mocks.cycles.mockReturnValue({
      isLoading: false,
      isError: false,
      data: { items: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 0 } },
    });
    mocks.permission.mockReturnValue(true);
  });

  it('shows an actionable empty state when there are no crop cycles', () => {
    render(
      <MemoryRouter>
        <CropsPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'No crop cycles found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plan a crop' })).toHaveAttribute('href', '/crops/new');
  });

  it('hides creation links without crop_cycle.create permission', () => {
    mocks.permission.mockReturnValue(false);
    render(
      <MemoryRouter>
        <CropsPage />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: /add crop|plan a crop/i })).not.toBeInTheDocument();
  });

  it('requests only failed crop cycles from the Failed filter', () => {
    render(
      <MemoryRouter>
        <CropsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Failed' }));

    expect(mocks.cycles).toHaveBeenLastCalledWith({ status: 'FAILED', limit: 50 });
  });
});
