import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Business portal rendering error', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return <main className="p-8">Something went wrong. Please refresh the page.</main>;
    }
    return this.props.children;
  }
}
