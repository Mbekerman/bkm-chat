import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { SessaoProvider } from './lib/sessao';
import { aplicarTema } from './lib/tema';
import './styles.css';

aplicarTema();
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => aplicarTema());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SessaoProvider>
        <App />
      </SessaoProvider>
    </BrowserRouter>
  </StrictMode>,
);
