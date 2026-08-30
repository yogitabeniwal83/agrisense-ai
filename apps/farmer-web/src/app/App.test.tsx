import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { App } from './App';
import { authService } from '../services/auth-service';
import { useAuthStore } from '../store/auth-store';

describe('Farmer portal', () => {
  it('protects the farmer workspace and renders sign in', async () => {
    useAuthStore.setState({
      accessToken: null,
      user: null,
      organization: null,
      initialized: false,
    });
    vi.spyOn(authService, 'refresh').mockRejectedValueOnce(new Error('No session'));
    window.history.pushState({}, '', '/dashboard');
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Sign in to your farm' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toBeInTheDocument();
  });
});
