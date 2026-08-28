import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from '../../components/layout/AppLayout';
import { HealthPage } from '../../pages/HealthPage';
import { HomePage } from '../../pages/HomePage';
import { NotFoundPage } from '../../pages/NotFoundPage';

export const futureRoutes = [
  '/login',
  '/register',
  '/dashboard',
  '/farms',
  '/farms/:farmId',
  '/fields',
  '/crops',
  '/weather',
  '/disease-scanner',
  '/soil',
  '/fertilizer',
  '/irrigation',
  '/market-prices',
  '/equipment',
  '/bookings',
  '/accounting',
  '/ai-assistant',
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
