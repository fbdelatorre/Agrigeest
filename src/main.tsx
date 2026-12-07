import './lib/reviewBootstrap';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { setupInstallPrompt } from './pwa';
import {setupApplicationUpdates} from './pwaUpdates';
import ApplicationUpdateNotice from './components/ui/ApplicationUpdateNotice';

// Configura o prompt de instalação do PWA o mais cedo possível
setupInstallPrompt();
setupApplicationUpdates();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ApplicationUpdateNotice />
    <App />
  </StrictMode>
);
