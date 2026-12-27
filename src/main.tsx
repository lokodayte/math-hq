import '@fontsource-variable/noto-sans';
import '@fontsource-variable/noto-sans-armenian';
import '@fontsource-variable/noto-serif-armenian';
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App.tsx';
import { registerServiceWorker } from './app/pwa.ts';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
registerServiceWorker();
