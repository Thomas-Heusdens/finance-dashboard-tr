import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/red-hat-display/wght.css';
import { App } from './App.tsx';
import './i18n.ts';
import './look/look.css';
import { startTheme } from './theme.ts';

startTheme();

const root = document.getElementById('root');
if (root) createRoot(root).render(<StrictMode><App /></StrictMode>);
