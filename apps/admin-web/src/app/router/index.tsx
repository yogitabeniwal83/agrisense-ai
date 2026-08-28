import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from '../../components/layout/AppLayout';
import { HealthPage } from '../../pages/HealthPage';
import { HomePage } from '../../pages/HomePage';
import { NotFoundPage } from '../../pages/NotFoundPage';

export const futureRoutes = [
  '/dashboard',
  '/farmers',
  '/businesses',
  '/farms',
  '/crops',
  '/diseases',
  '/fertilizers',
  '/equipment',
  '/bookings',
  '/market-data',
  '/subscriptions',
  '/payments',
  '/ai-models',
  '/ai-usage',
  '/support',
  '/audit-logs',
  '/system-health',
  '/settings',
] as const;

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'health', element: <HealthPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
