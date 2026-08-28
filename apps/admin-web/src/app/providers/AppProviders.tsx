import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { queryClient } from '../../lib/query-client';
import { router } from '../router';

export function AppProviders() {
  return (
    <QueryClientProvider client={queryClient}>
      {/* AuthenticationProvider will wrap authenticated routes in Prompt 002. */}
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
