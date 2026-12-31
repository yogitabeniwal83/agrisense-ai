import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from '../../components/layout/AppLayout';
import { HealthPage } from '../../pages/HealthPage';
import { HomePage } from '../../pages/HomePage';
import { NotFoundPage } from '../../pages/NotFoundPage';
import { LoginPage } from '../../pages/LoginPage';
import { ProtectedRoute } from '../../features/auth/ProtectedRoute';
import {
  AdjudicationsPage,
  AssignmentsPage,
  ProgressPage,
  ReviewCasePage,
  ReviewDashboardPage,
  ReviewQueuePage,
} from '../../features/disease-review/ReviewPages';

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
  { path: '/login', element: <LoginPage /> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: '/',
        element: <AppLayout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'health', element: <HealthPage /> },
          { path: 'ai-governance/disease-review', element: <ReviewDashboardPage /> },
          { path: 'ai-governance/disease-review/queue', element: <ReviewQueuePage /> },
          { path: 'ai-governance/disease-review/cases/:caseId', element: <ReviewCasePage /> },
          { path: 'ai-governance/disease-review/assignments', element: <AssignmentsPage /> },
          { path: 'ai-governance/disease-review/adjudications', element: <AdjudicationsPage /> },
          { path: 'ai-governance/disease-review/progress', element: <ProgressPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
