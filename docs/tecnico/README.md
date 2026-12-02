# Manual técnico

Como o BKM Chat é feito, implantado e mantido.

- [Arquitetura](../arquitetura.md)
- [Banco](banco.md)
- [Deploy](deploy.md)
- [Segurança](seguranca.md)
- [Histórico de mudanças](CHANGELOG.md)

Todo PR atualiza o arquivo deste manual que trata do assunto e acrescenta uma linha ao `CHANGELOG.md`.

## Front das conversas

- `lib/chat.ts`: tipos e ganchos. `useConversas` lê `chat.minhas_conversas()` e se refaz a cada evento do Realtime em `mensagens`, `membros` e `canais` (e a cada minuto, de reserva). `useMensagens(canal, fio)` lê `chat.v_mensagens` (60 por vez, "Mensagens anteriores" busca mais) e relê só a mensagem que mudou. `useMembros` junta `chat.membros` e `pessoas.pessoas`.
- Endereços: `/c/<conversa>` abre a conversa; `?fio=<mensagem>` abre a thread no painel da direita.
- `Compositor.tsx`: Enter envia; o @ lista só os membros e manda ao banco os ids marcados que continuam no texto (o banco descarta quem não está na conversa).
- Ler marca como lido (`chat.marcar_lido`) até a última mensagem, quando a aba está visível.
