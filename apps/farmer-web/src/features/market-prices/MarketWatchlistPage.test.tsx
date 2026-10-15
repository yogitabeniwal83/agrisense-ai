import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MarketWatchlistPage } from './MarketWatchlistPage';

const mocks = vi.hoisted(() => ({
  createWatch: vi.fn(),
}));

vi.mock('../auth/use-profile', () => ({ usePermission: () => true }));
vi.mock('../crops/hooks', () => ({
  useCropMaster: () => ({
    data: { items: [{ id: 'crop-a', name: 'Mustard' }] },
  }),
}));
vi.mock('./hooks', () => ({
  useMarketWatches: () => ({ isLoading: false, data: [] }),
  useMarketAlerts: () => ({ isLoading: false, data: [] }),
  useRelevantMarkets: () => ({
    data: [{ id: 'market-a', name: 'Jaipur APMC', state: 'Rajasthan' }],
  }),
  useCreateMarketWatch: () => ({
    mutate: mocks.createWatch,
    isPending: false,
    error: null,
  }),
  useAcknowledgeMarketAlert: () => ({ mutate: vi.fn(), error: null }),
}));

describe('MarketWatchlistPage target-price input', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(['2000', '5000', '2200', '2200.50'])(
    'accepts and submits the normal INR target %s',
    (targetPrice) => {
      render(
        <MemoryRouter>
          <MarketWatchlistPage />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: /add watch/i }));
      fireEvent.change(screen.getByLabelText('Crop'), { target: { value: 'crop-a' } });
      fireEvent.change(screen.getByLabelText('Market'), { target: { value: 'market-a' } });
      const input = screen.getByLabelText('Target INR / quintal') as HTMLInputElement;

      expect(input).toHaveAttribute('min', '0.01');
      expect(input).toHaveAttribute('step', '0.01');
      fireEvent.change(input, { target: { value: targetPrice } });
      expect(input.checkValidity()).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Create watch' }));

      expect(mocks.createWatch).toHaveBeenCalledWith(
        {
          cropId: 'crop-a',
          marketId: 'market-a',
          targetPrice,
          direction: 'ABOVE',
        },
        expect.any(Object),
      );
    },
  );

  it.each(['0', '-1', '2200.001'])(
    'rejects the invalid target %s before submission',
    (targetPrice) => {
      render(
        <MemoryRouter>
          <MarketWatchlistPage />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: /add watch/i }));
      const input = screen.getByLabelText('Target INR / quintal') as HTMLInputElement;
      fireEvent.change(input, { target: { value: targetPrice } });

      expect(input.checkValidity()).toBe(false);
    },
  );
});
