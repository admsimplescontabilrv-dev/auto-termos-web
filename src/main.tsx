import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

const App = lazy(() => import('./App.tsx'));
const PortalClientesApp = lazy(() => import('./pages/PortalClientesApp.tsx'));

const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
const isPortalClientes =
  pathname === '/clientes' ||
  pathname.startsWith('/clientes/') ||
  pathname === '/portal' ||
  pathname.startsWith('/portal/');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center text-sm">
          Carregando...
        </div>
      }
    >
      {isPortalClientes ? <PortalClientesApp /> : <App />}
    </Suspense>
  </StrictMode>,
);
