# BKM Chat

Chat da BKM (incorporadora MCMV): canais, subcanais e conversas individuais, com cara de "WhatsApp do Google" (Material 3 sobre a marca BKM). Produto **isolado** dos demais sistemas da BKM (repositório, banco e host próprios), para servir ao BKM Terrenos, ao ERP e a outros sistemas e, no futuro, ser o canal oficial de comunicação da empresa. Pedido do Moises em 2/dez/2026; proposta em https://claude.ai/artifact/4cSzNqDyvcqMTALYbNiaPw.

Idioma do produto, do código de domínio e dos commits: português.

## Estado

Fase 0 (base) em andamento: login com Google, cadastro central de pessoas (esquema `pessoas`) e o esqueleto da tela. Ver `docs/arquitetura.md` e `docs/adr/0001-decisoes-iniciais.md`.

## Stack

- Front: React 18 + TypeScript + Vite (`apps/web`), react-router, supabase-js. Sem biblioteca de UI; estilos em `apps/web/src/styles.css` (Material 3 com os mesmos tokens do BKM Terrenos).
- Banco: Supabase. Esquemas próprios: `pessoas` (cadastro central) e `chat` (a partir da fase 1); os dois precisam estar em **Settings → API → Exposed schemas**. Nada no `public`.
- **Desenvolvimento:** projeto `bkm_dev` (ref `zwxvmotxnjvnoigroqds`, organização BKM), que concentra os bancos de desenvolvimento da BKM (decisão do Moises, 2/dez/2026). Ali também mora o ERP de desenvolvimento (esquemas `erp`, `sienge`, `bi`, tarefas agendadas que gravam no Sienge): **nunca tocar nesses esquemas**. O login (Auth) é dividido com o ERP de teste.
- **Produção:** projeto Supabase próprio, a criar (só com o ok do Moises, gera cobrança).
- Host: Cloud Run, `Dockerfile` (build Vite + Caddy); o Caddy põe `SUPABASE_URL`, `SUPABASE_KEY` e `AMBIENTE` nas metas da página.

## Comandos

```bash
bash supabase/tests/run.sh      # migrations + testes num Postgres 16 temporário (como usuário postgres, não root)
cd apps/web && npm install && npm run dev     # precisa de apps/web/.env.local (ver .env.example)
npm run build
```

Toda mudança no banco é migration nova em `supabase/migrations/` com teste em `supabase/tests/`, e todo SQL avulso termina com o `revoke` das funções novas.

## Decisões (Moises, 2/dez/2026)

- **Construir** o próprio chat (não Google Chat, não Mattermost/Rocket.Chat).
- Hierarquia de **dois níveis**: canal e subcanal. Nada de subcanal dentro de subcanal.
- Três tipos de conversa: canal de sistema (criado por um sistema, como o canal do terreno), canal de pessoas (criado por qualquer usuário) e conversa individual ou grupo pequeno.
- Canal do terreno e subcanais (estudo de massa, viabilidade...) **nascem na primeira mensagem**, ou quando um usuário os cria no chat. Nunca vazios.
- O canal do terreno só aparece na barra lateral de quem escreveu, foi marcado, é o responsável do terreno ou clicou em Seguir. Os demais chegam pela ficha ou pela busca.
- Quem vê o terreno no Terrenos entra no canal dele (o Terrenos manda a lista). Leitura e Básico **leem e escrevem**.
- Admin do canal do terreno: o **gestor do responsável atual** do terreno e o diretor (regra do Terrenos, que manda a lista de administradores; o chat só aplica, 8/dez/2026). O admin pode chamar para a conversa quem não vê o terreno: a pessoa entra **só no chat**, sem ganhar acesso ao Terrenos. Quem é chamado entra no canal e em todos os subcanais dele.
- Canais podem ser **arquivados**.
- Conversa individual: só quem está nela lê. Acesso da diretoria só por pedido formal, registrado, nunca por tela do sistema.
- **Cadastro central de pessoas**: página com todos os e-mails @bkm.com.br e em quais sistemas cada um está habilitado (Chat, Terrenos, ERP...). Mora no projeto do chat, em esquema separado, com a lista lida do Google Workspace (Directory API, só leitura, autorizada uma vez por um administrador do Workspace).
- **Só computador primeiro**; depois PWA; depois app de loja.
- Chat atual dos estudos no Terrenos (`app.estudo_mensagens`): migrar na fase 2 e desligar o atual.
- Banco de teste separado do de produção desde o início.
- Nome "BKM Chat" e repositório `Mbekerman/bkm-chat`, provisórios.
- Threads estilo Slack: em aberto (proposta: resposta em painel lateral no MVP; lista "Threads que sigo" na fase 3).
- **Chat central** (8/dez/2026, `docs/adr/0002-chat-central-para-sistemas.md`): todo sistema (Terrenos, ERP, CRM, MCP) usa a mesma API com chave própria; tipos de objeto e citações são dados do sistema dono; a citação mostra só código e nome público curto.

## Regras de arquitetura (não quebrar)

1. **O chat não conhece os sistemas que o usam.** Um canal de sistema guarda só sistema + tipo de objeto + id ("terrenos, terreno, A123"). Quem pode ver o objeto é decidido pelo sistema dono, que manda a lista ao chat; o chat nunca lê o banco de outro sistema, e nenhum sistema lê o banco do chat.
2. **O @ só lista e só avisa quem está na conversa.**
3. **Mensagem nunca é apagada de verdade:** apagar deixa "Mensagem apagada"; editar guarda a versão anterior.
4. **Sem regra no código do front:** permissão e regra de negócio no banco (RLS e RPC), como no BKM Terrenos.

## Documentação obrigatória

Todo PR atualiza, no mesmo PR, `docs/tecnico/` (seção afetada + `CHANGELOG.md`) e, quando a mudança é visível ao usuário, `docs/manual-usuario/` (seção afetada + `CHANGELOG.md`). Mudança de permissão, login, RLS, função `security definer`, segredo ou integração externa atualiza `docs/tecnico/seguranca.md`.

## Fluxo

Branch de trabalho → PR para `develop` → conferir no ambiente de desenvolvimento → PR `develop → main`. Merge só com ok explícito do Moises.
