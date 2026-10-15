import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MarketPricesPage } from './MarketPricesPage';

const mocks = vi.hoisted(() => ({
  crops: vi.fn(),
  farms: vi.fn(),
  fields: vi.fn(),
  latest: vi.fn(),
  history: vi.fn(),
  summary: vi.fn(),
}));
vi.mock('../crops/hooks', () => ({ useCropMaster: mocks.crops }));
vi.mock('../farms/hooks', () => ({ useFarms: mocks.farms }));
vi.mock('../fields/hooks', () => ({ useFields: mocks.fields }));
vi.mock('./hooks', () => ({
  useLatestMarketPrices: mocks.latest,
  useMarketPriceHistory: mocks.history,
  useCropMarketSummary: mocks.summary,
}));

describe('MarketPricesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.crops.mockReturnValue({
      isLoading: false,
      data: { items: [{ id: 'crop-a', name: 'Mustard' }] },
    });
    mocks.farms.mockReturnValue({ data: { items: [] } });
    mocks.fields.mockReturnValue({ data: { items: [] } });
    mocks.latest.mockReturnValue({ isLoading: false, isError: false, data: undefined });
    mocks.history.mockReturnValue({ data: undefined });
    mocks.summary.mockReturnValue({ isLoading: false, isError: false, data: undefined });
  });

  it('labels the source as latest available and never presents it as a prediction', () => {
    render(
      <MemoryRouter>
        <MarketPricesPage />
      </MemoryRouter>,
    );
    expect(screen.getByText('Market prices')).toBeInTheDocument();
    expect(screen.getByText(/Official latest-available mandi prices/)).toBeInTheDocument();
    expect(screen.getByText(/No price prediction or trading advice/)).toBeInTheDocument();
  });

  it('shows an explicit unavailable state instead of mock prices', () => {
    mocks.latest.mockReturnValue({ isLoading: false, isError: true });
    render(
      <MemoryRouter>
        <MarketPricesPage />
      </MemoryRouter>,
    );
    expect(screen.getByText('Market data unavailable')).toBeInTheDocument();
    expect(screen.getByText(/No mapped official market data/)).toBeInTheDocument();
  });
});
