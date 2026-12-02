# BKM Chat

Chat da BKM (incorporadora MCMV): canais, subcanais e conversas individuais, com cara de "WhatsApp do Google" (Material 3 sobre a marca BKM). Produto **isolado** dos demais sistemas da BKM (repositório, banco e host próprios), para servir ao BKM Terrenos, ao ERP e a outros sistemas e, no futuro, ser o canal oficial de comunicação da empresa. Pedido do Moises em 2/dez/2026; proposta em https://claude.ai/artifact/4cSzNqDyvcqMTALYbNiaPw.

Idioma do produto, do código de domínio e dos commits: português.

## Estado

Fase 0 (base) em andamento. Ainda sem código de aplicação nem banco. Ver `docs/arquitetura.md` e `docs/adr/0001-decisoes-iniciais.md`.

## Decisões (Moises, 2/dez/2026)

- **Construir** o próprio chat (não Google Chat, não Mattermost/Rocket.Chat).
- Hierarquia de **dois níveis**: canal e subcanal. Nada de subcanal dentro de subcanal.
- Três tipos de conversa: canal de sistema (criado por um sistema, como o canal do terreno), canal de pessoas (criado por qualquer usuário) e conversa individual ou grupo pequeno.
- Canal do terreno e subcanais (estudo de massa, viabilidade...) **nascem na primeira mensagem**, ou quando um usuário os cria no chat. Nunca vazios.
- O canal do terreno só aparece na barra lateral de quem escreveu, foi marcado, é o responsável do terreno ou clicou em Seguir. Os demais chegam pela ficha ou pela busca.
- Quem vê o terreno no Terrenos entra no canal dele (o Terrenos manda a lista). Leitura e Básico **leem e escrevem**.
- Admin do canal do terreno: o **gestor do responsável atual** do terreno e o diretor. O admin pode chamar para a conversa quem não vê o terreno: a pessoa entra **só no chat**, sem ganhar acesso ao Terrenos. Quem é chamado entra no canal e em todos os subcanais dele.
- Canais podem ser **arquivados**.
- Conversa individual: só quem está nela lê. Acesso da diretoria só por pedido formal, registrado, nunca por tela do sistema.
- **Cadastro central de pessoas**: página com todos os e-mails @bkm.com.br e em quais sistemas cada um está habilitado (Chat, Terrenos, ERP...). Mora no projeto do chat, em esquema separado, com a lista lida do Google Workspace (Directory API, só leitura, autorizada uma vez por um administrador do Workspace).
- **Só computador primeiro**; depois PWA; depois app de loja.
- Chat atual dos estudos no Terrenos (`app.estudo_mensagens`): migrar na fase 2 e desligar o atual.
- Banco de teste separado do de produção desde o início.
- Nome "BKM Chat" e repositório `Mbekerman/bkm-chat`, provisórios.
- Threads estilo Slack: em aberto (proposta: resposta em painel lateral no MVP; lista "Threads que sigo" na fase 3).

## Regras de arquitetura (não quebrar)

1. **O chat não conhece os sistemas que o usam.** Um canal de sistema guarda só sistema + tipo de objeto + id ("terrenos, terreno, A123"). Quem pode ver o objeto é decidido pelo sistema dono, que manda a lista ao chat; o chat nunca lê o banco de outro sistema, e nenhum sistema lê o banco do chat.
2. **O @ só lista e só avisa quem está na conversa.**
3. **Mensagem nunca é apagada de verdade:** apagar deixa "Mensagem apagada"; editar guarda a versão anterior.
4. **Sem regra no código do front:** permissão e regra de negócio no banco (RLS e RPC), como no BKM Terrenos.

## Documentação obrigatória

Todo PR atualiza, no mesmo PR, `docs/tecnico/` (seção afetada + `CHANGELOG.md`) e, quando a mudança é visível ao usuário, `docs/manual-usuario/` (seção afetada + `CHANGELOG.md`). Mudança de permissão, login, RLS, função `security definer`, segredo ou integração externa atualiza `docs/tecnico/seguranca.md`.

## Fluxo

Branch de trabalho → PR para `develop` → conferir no ambiente de desenvolvimento → PR `develop → main`. Merge só com ok explícito do Moises.
