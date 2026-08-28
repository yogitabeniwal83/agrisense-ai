import { render, screen } from '@testing-library/react';
import { App } from './App';

describe('Farmer portal', () => {
  it('renders its initialized foundation', async () => {
    window.history.pushState({}, '', '/');
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'AgriSense AI' })).toBeInTheDocument();
    expect(screen.getByText('Frontend initialized successfully.')).toBeInTheDocument();
  });
});
