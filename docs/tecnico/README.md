# Manual técnico

Como o BKM Chat é feito, implantado e mantido.

- [Arquitetura](../arquitetura.md)
- [Banco](banco.md)
- [Deploy](deploy.md)
- [Segurança](seguranca.md)
- [Histórico de mudanças](CHANGELOG.md)

Todo PR atualiza o arquivo deste manual que trata do assunto e acrescenta uma linha ao `CHANGELOG.md`.

## Front das conversas

- `lib/chat.ts`: tipos e ganchos. `useConversas` (contexto único, `ConversasProvider` na `Moldura`) lê `chat.minhas_conversas()` e se refaz a cada evento do Realtime em `mensagens`, `membros` e `canais` (e a cada minuto, de reserva). `useMensagens(canal, fio)` lê `chat.v_mensagens` (60 por vez, "Mensagens anteriores" busca mais) e relê só a mensagem que mudou. `useMembros` junta `chat.membros` e `pessoas.pessoas`.
- `lib/avisos.ts`: avisos de mensagem nova com a aba aberta. Compara cada lista nova da barra com a anterior: conversa que ganhou não lida (ou menção) avisa conforme `membros.avisos` (`tudo`, `mencoes`, `nada`), menos a conversa aberta com a aba à vista. Som de duas notas pelo Web Audio (só depois do primeiro clique, regra do navegador), aviso pela Notification API quando a aba não está à vista (clicar abre a conversa), número no título da aba e no rail. Som e aviso na tela no `localStorage` (`bkm-chat-avisos`). Sem service worker: com o site fechado não há aviso (fica para o PWA).
- `lib/larguras.ts` e `components/Alca.tsx`: larguras da barra das conversas (`lista`), da thread (`fio`) e do painel da direita (`gaveta`), arrastadas pela borda e guardadas no `localStorage` (`bkm-chat-larguras`); entram no grid pelas variáveis CSS `--l-lista`, `--l-fio` e `--l-gaveta`. A conversa aberta fica com o resto e o arraste para antes de ela passar de 360 px. Abaixo de 860 px de tela não há alça (uma coluna por vez).
- `lib/tema.ts` e `components/MenuTema.tsx`: tema Claro, Escuro ou Automático (segue o sistema), guardado no `localStorage` (`bkm-chat-tema`) e ligado por `html[data-tema="escuro"]`; o `index.html` aplica antes de a página aparecer. As cores do escuro ficam no fim do `styles.css` (esquema escuro do Material 3, como no BKM Terrenos) e o fundo das mensagens usa `public/grafismo-escuro.svg`, o mesmo desenho do claro em tom grafite (`python3 tools/grafismo/gera.py "#222428" apps/web/public/grafismo-escuro.svg`).
- `components/PaginaConversa.tsx`: dados da conversa na terceira coluna (foto, nome, descrição, mídias, links, arquivos, favoritas, avisos, permissões, pessoas).
- Endereços: `/c/<conversa>` abre a conversa; `?fio=<mensagem>` abre a thread no painel da direita.
- `Compositor.tsx`: Enter envia; o @ lista só os membros e manda ao banco os ids marcados que continuam no texto (o banco descarta quem não está na conversa).
- Ler marca como lido (`chat.marcar_lido`) até a última mensagem, quando a aba está visível.
