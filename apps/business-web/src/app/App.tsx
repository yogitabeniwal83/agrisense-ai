import { ErrorBoundary } from '../components/common/ErrorBoundary';
import { AppProviders } from './providers/AppProviders';

export function App() {
  return (
    <ErrorBoundary>
      <AppProviders />
    </ErrorBoundary>
  );
}
