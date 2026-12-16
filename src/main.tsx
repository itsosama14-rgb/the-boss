import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import AuthCallbackPage from './components/AuthCallbackPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import ResetPasswordPage from './components/ResetPasswordPage';
import './index.css';

function normalizePathname(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

function RootRouter() {
  const [pathname, setPathname] = useState(() => normalizePathname(window.location.pathname));

  if (pathname === '/reset-password') {
    return <ResetPasswordPage />;
  }
  if (pathname === '/auth/callback') {
    return <AuthCallbackPage onComplete={() => setPathname('/')} />;
  }
  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <RootRouter />
    </ErrorBoundary>
  </StrictMode>,
);
