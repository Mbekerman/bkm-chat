# Arquitetura

Resumo da proposta aprovada em 2/dez/2026 (documento completo: https://claude.ai/artifact/4cSzNqDyvcqMTALYbNiaPw).

## Peças

| Peça | O quê |
| --- | --- |
| Repositório | `Mbekerman/bkm-chat`, com `develop` (desenvolvimento) e `main` (produção) |
| Banco de produção | Projeto Supabase próprio (a criar), região São Paulo: Postgres, Realtime, Storage e Auth |
| Banco de desenvolvimento | Projeto `bkm_dev` (organização BKM), que concentra os bancos de desenvolvimento da BKM; o chat usa só os esquemas `chat` e `pessoas` |
| Host | Serviços `bkm-chat` e `bkm-chat-dev` no Cloud Run, projeto `bkm-terrenos` do Google Cloud, conta de serviço própria |
| Login | Google do Workspace @bkm.com.br, mesmo app OAuth "Interno" do Terrenos |

## Integração com outros sistemas

O chat é central e não conhece nenhum sistema (desenho aprovado em 8/dez/2026; ver `docs/adr/0002-chat-central-para-sistemas.md`). Terrenos, ERP, CRM e o MCP usam a mesma "tomada":

- **Chave por sistema**, criada pelo administrador do cadastro (`chat.criar_chave`), guardada só como resumo. O sistema chama as funções `chat.api_*` com a chave pública do Supabase e a chave dele no cabeçalho `x-chat-chave`, pelo servidor, com fila e nova tentativa; o cadastro no sistema nunca trava por causa do chat.
- **Tipos de objeto** (`chat.api_tipo`): terreno, estudo de massa, viabilidade, pedido de compra, título, tratativa, cliente, corretor... com nome, ícone, atalho de citação (/t, /pedido), se tem conversa e se pode ser citado.
- **Objetos** (`chat.api_objeto`): código, nome público curto e neutro, endereço no sistema, objeto de cima (a conversa vira subcanal da dele), quem vê e quem administra (e-mails), ativo ou inativo (inativo arquiva a conversa).
- **Conversa do objeto**: nasce na primeira mensagem, com quem vê; quem perde o acesso sai; o administrador é o que o sistema disser; quem o administrador chamou só no chat fica, sem ganhar acesso ao sistema.
- **Citação**: na conversa, /atalho e o código ou nome; aparece o chip com o código e o nome público, que todos da conversa veem, e o clique abre o objeto no sistema dono, que confere o acesso. Cita quem vê o objeto (ou qualquer um, se o sistema o marcou como aberto).
- Dentro do sistema, o chat aparece embutido (ex.: aba Chat das janelas de estudo no Terrenos). A sessão do chat sai do crachá do sistema, conferido pela chave pública dele; plano B: um clique em "Entrar com Google".
- A seguir: avisos automáticos do sistema na conversa, a ligação do Terrenos e o MCP por cima das mesmas funções.

## Cadastro central de pessoas

Esquema separado no projeto do chat. Lista todos os e-mails @bkm.com.br (lidos do Google Workspace) e em quais sistemas cada pessoa está habilitada. Os sistemas consultam quem está habilitado por ele.

## Recursos

| Recurso | Como |
| --- | --- |
| Tempo real | Supabase Realtime, mensagem anunciada só aos membros do canal |
| Notificação | Web Push pelo servidor; por canal: Tudo, Só @ e respostas, Nada |
| Anexos | Supabase Storage, pasta por canal, só membros, até 25 MB |
| Busca | Busca de texto do Postgres em português, sem acento, nos canais da pessoa |
| Retenção | Para sempre; apagar deixa "Mensagem apagada"; edição guarda a anterior |

## Fases

| Fase | Entrega |
| --- | --- |
| 0. Base | Repositório, bancos, serviços, login, prova da sessão única |
| 1. MVP | Barra lateral, canais e subcanais, convites, conversas individuais, texto, @, responder, editar, apagar, anexos, não lidas, tempo real, notificação, arquivar canal, cadastro central de pessoas |
| 2a. Chat central | Tipos de objeto por sistema, objetos com quem vê e quem administra, chaves, API, citações (feito em 8/dez/2026) |
| 2. Integração com o Terrenos | Canal por terreno, subcanais dos estudos, quem vê, chat embutido, citações, migração do chat dos estudos |
| 3. Acabamento | Busca, reações, fixar, resumo por e-mail, Seguir, threads que sigo |
| 4. Celular | PWA, depois app de loja |
