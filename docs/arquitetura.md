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

- Cada sistema ligado (Terrenos hoje; ERP depois) tem uma chave de acesso à API do chat.
- O sistema pede o canal do objeto e manda a lista de quem o vê, pelo servidor, com fila e nova tentativa. O cadastro no sistema nunca trava por causa do chat.
- Dentro do sistema, o chat aparece embutido (ex.: aba Chat das janelas de estudo no Terrenos). A sessão do chat sai do crachá do sistema, conferido pela chave pública dele; plano B: um clique em "Entrar com Google".
- Citações de objetos (ex.: /m e /v no Terrenos) são pedidas ao sistema dono, e o chip abre o objeto lá.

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
| 2. Integração com o Terrenos | Canal por terreno, subcanais dos estudos, quem vê, chat embutido, citações, migração do chat dos estudos |
| 3. Acabamento | Busca, reações, fixar, resumo por e-mail, Seguir, threads que sigo |
| 4. Celular | PWA, depois app de loja |
