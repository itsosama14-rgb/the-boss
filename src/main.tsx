import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import ResetPasswordPage from './components/ResetPasswordPage';
import './index.css';

const isPasswordResetRoute = window.location.pathname.replace(/\/$/, '') === '/reset-password';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {isPasswordResetRoute ? <ResetPasswordPage /> : <App />}
    </ErrorBoundary>
  </StrictMode>,
);
