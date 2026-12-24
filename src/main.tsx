import '@fontsource-variable/archivo/standard.css';
import '@fontsource-variable/spline-sans-mono/wght.css';
import './styles/index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { watchInstall } from './app/install';
import { startServiceWorker } from './app/serviceWorker';

watchInstall();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
startServiceWorker();
