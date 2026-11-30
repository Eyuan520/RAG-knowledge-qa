import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import '@/index.css';
import '@/styles/tokens.css';
import '@/styles/base.css';
import '@/styles/app.css';
import '@/styles/chat.css';
import '@/styles/library.css';
import '@/styles/chunks.css';
import '@/styles/settings.css';
import { applyTheme, initialTheme } from '@/lib/settings';
import App from '@/App';

applyTheme(initialTheme());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
