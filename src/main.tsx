import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/600.css';
import './themes/system7-classic/theme.css';
import './themes/seven-2000/theme.css';
import './themes/aero/theme.css';
import './themes/modern/theme.css';
import './themes/future/theme.css';
import { registerApps } from './apps';
import { App } from './App';
import { registerServiceWorker } from './pwa/register';

registerApps();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
if (import.meta.env.PROD) registerServiceWorker(navigator);
