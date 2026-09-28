import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { authService } from '../services/auth-service';
import { useAuthStore } from '../store/auth-store';
import { AcceptInvitationPage } from './AcceptInvitationPage';

describe('AcceptInvitationPage', () => {
  it('submits the URL token and starts the returned organization session', async () => {
    useAuthStore.setState({
      accessToken: null,
      user: null,
      organization: null,
      initialized: true,
    });
    const session = {
      accessToken: 'accepted-access-token',
      user: {
        id: 'user-id',
        email: 'member@example.test',
        firstName: 'New',
        lastName: 'Member',
      },
      organization: { id: 'organization-id', name: 'Green Valley', type: 'FARMER' as const },
    };
    const accept = vi.spyOn(authService, 'acceptInvitation').mockResolvedValueOnce(session);

    render(
      <MemoryRouter initialEntries={['/accept-invitation?token=invitation-token']}>
        <Routes>
          <Route path="/accept-invitation" element={<AcceptInvitationPage />} />
          <Route path="/dashboard" element={<p>Dashboard ready</p>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'New' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Member' } });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'AgriSense#2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /accept invitation/i }));

    await waitFor(() =>
      expect(accept).toHaveBeenCalledWith({
        token: 'invitation-token',
        firstName: 'New',
        lastName: 'Member',
        password: 'AgriSense#2026',
      }),
    );
    expect(await screen.findByText('Dashboard ready')).toBeInTheDocument();
    expect(useAuthStore.getState().accessToken).toBe('accepted-access-token');
  });

  it('shows a useful error when the link has no token', () => {
    render(
      <MemoryRouter initialEntries={['/accept-invitation']}>
        <AcceptInvitationPage />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole('heading', { name: 'Invitation link is incomplete' }),
    ).toBeInTheDocument();
  });
});
