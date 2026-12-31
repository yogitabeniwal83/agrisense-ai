import { render, screen } from '@testing-library/react';
import { App } from './App';
import { vi } from 'vitest';

vi.mock('../services/auth-service', () => ({
  authService: {
    refresh: vi.fn().mockRejectedValue(new Error('no session')),
    login: vi.fn(),
    logout: vi.fn(),
  },
}));

describe('Admin portal', () => {
  it('protects the administration portal behind sign in', async () => {
    window.history.pushState({}, '', '/');
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Agronomic Review Portal' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Internal access')).toBeInTheDocument();
  });
});
