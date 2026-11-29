import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { MicroMarketsProvider } from './lib/markets.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <MicroMarketsProvider>
      <App />
    </MicroMarketsProvider>
  </ErrorBoundary>
);
