import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from '../../components/layout/AppLayout';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { ProtectedRoute } from '../../features/auth/ProtectedRoute';
import { DashboardPage } from '../../pages/DashboardPage';
import { LoginPage } from '../../pages/LoginPage';
import { NotFoundPage } from '../../pages/NotFoundPage';
import { OrganizationPage } from '../../pages/OrganizationPage';
import { ProfilePage } from '../../pages/ProfilePage';
import { RegisterPage } from '../../pages/RegisterPage';
import { TeamPage } from '../../pages/TeamPage';
import { AcceptInvitationPage } from '../../pages/AcceptInvitationPage';
import { FarmsPage } from '../../features/farms/FarmsPage';
import { FarmFormPage } from '../../features/farms/FarmFormPage';
import { FarmDetailPage } from '../../features/farms/FarmDetailPage';
import { FieldsPage } from '../../features/fields/FieldsPage';
import { FieldFormPage } from '../../features/fields/FieldFormPage';
import { FieldDetailPage } from '../../features/fields/FieldDetailPage';
import { CropsPage } from '../../features/crops/CropsPage';
import { CropFormPage } from '../../features/crops/CropFormPage';
import { CropDetailPage } from '../../features/crops/CropDetailPage';
import { WeatherPage } from '../../features/weather/WeatherPage';

export const futureRoutes = [
  '/login',
  '/register',
  '/accept-invitation',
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
    element: <AuthLayout />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/accept-invitation', element: <AcceptInvitationPage /> },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: '/', element: <Navigate to="/dashboard" replace /> },
          { path: '/dashboard', element: <DashboardPage /> },
          { path: '/farms', element: <FarmsPage /> },
          { path: '/farms/new', element: <FarmFormPage /> },
          { path: '/farms/:farmId', element: <FarmDetailPage /> },
          { path: '/farms/:farmId/edit', element: <FarmFormPage /> },
          { path: '/farms/:farmId/fields/new', element: <FieldFormPage /> },
          { path: '/fields', element: <FieldsPage /> },
          { path: '/fields/:fieldId', element: <FieldDetailPage /> },
          { path: '/fields/:fieldId/edit', element: <FieldFormPage /> },
          { path: '/crops', element: <CropsPage /> },
          { path: '/crops/new', element: <CropFormPage /> },
          { path: '/crops/:cropCycleId', element: <CropDetailPage /> },
          { path: '/weather', element: <WeatherPage /> },
          { path: '/profile', element: <ProfilePage /> },
          { path: '/organization', element: <OrganizationPage /> },
          { path: '/team', element: <TeamPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]);
