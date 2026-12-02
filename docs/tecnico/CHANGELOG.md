# Histórico técnico

| Data | PR | O que mudou |
| --- | --- | --- |
| 2/dez/2026 | #1 | Repositório criado: instruções, arquitetura, decisões e manuais. Esquema `pessoas` (cadastro central, com testes e aplicado no `bkm_dev`), site React com login Google, esqueleto das conversas e página Pessoas, Dockerfile com Caddy e CI. |
| 2/dez/2026 | #2 | Esquema `chat` (fase 1, banco): canais, subcanais herdando os membros, canais de sistema, conversas individuais e grupos, convites e administração, mensagens com citação, fio, @ só de membros, editar e apagar guardando o texto anterior, não lidas, arquivar e Seguir. RLS só para membros, Realtime e testes. Tela das conversas (`pages/Conversas.tsx`, `components/Conversa.tsx`, `Compositor.tsx`, `Janelas.tsx`, `lib/chat.ts`): barra com subcanais, mensagens ao vivo pelo Realtime, thread em painel, menu do botão direito. Fundo das mensagens com desenhos de construção em linha fina, tom sobre tom (`public/grafismo.svg`, gerado por `tools/grafismo/gera.py`). |
| 2/dez/2026 | #3 | Confirmação de apagar mensagem numa janela própria (`Confirmar` em `components/Janelas.tsx`), no lugar do `window.confirm`, que mostrava o endereço do site. |
| 2/dez/2026 | #4 | Barra das conversas lista, depois das conversas, todas as pessoas habilitadas no chat com quem ainda não há conversa a dois (`pessoas_do_chat`), em ordem de nome; o clique chama `abrir_conversa`. Some nos filtros Não lidas e Canais e entra na busca. |
| 2/dez/2026 | #5 | Barra das conversas: clicar de novo no canal já aberto recolhe ou abre os subcanais (`clicar` e `recolhidos` em `pages/Conversas.tsx`), como a seta. |
