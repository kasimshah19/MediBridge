import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/noto-sans-devanagari/400.css';
import '@fontsource/noto-sans-devanagari/500.css';
import '@fontsource/noto-sans-devanagari/600.css';
import '@fontsource/noto-sans-devanagari/700.css';
import './i18n';
import App from './App.jsx';
import './index.css';
import { initInstallPromptCapture } from './pwa/installPromptUtils';
import { registerPwaServiceWorker } from './pwa/registerPwa';

initInstallPromptCapture();
registerPwaServiceWorker();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
