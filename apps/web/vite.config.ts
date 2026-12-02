import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import versao from './versao.json';

/* número do PR e hora do build, para o selo do ambiente de desenvolvimento mostrar qual versão está no ar.
   Todo PR atualiza o número em apps/web/versao.json. */
const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date()).replace(',', '');

export default defineConfig({
  plugins: [react()],
  define: { __VERSAO__: JSON.stringify({ pr: versao.pr, build: hora }) },
  server: { port: 5174, host: true },
});
