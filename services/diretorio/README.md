# Serviço da lista do Google Workspace (`chat-diretorio`)

Lê do Google Workspace o nome, a foto e a situação (suspensa ou não) de todas as contas da BKM e
grava no cadastro central de pessoas (`pessoas.sincronizar_diretorio`). Pedido do Moises,
2/dez/2026, para o chat mostrar a foto do Google de todo mundo, inclusive de quem ainda não entrou.

- `GET /diretorio/saude` → `{ ok, configurado }`
- `POST /diretorio/sincronizar` com `Authorization: Bearer <token do Supabase>` →
  `{ lidas, novas, atualizadas, desativadas, fora_do_dominio }`

Quem pede é o administrador do cadastro, pelo botão **Atualizar do Google** da página Pessoas (o
Caddy do site leva `/diretorio/*` ao serviço pela variável `DIRETORIO_URL`). O serviço confere o
administrador antes de ler o Google e grava com o login de quem pediu.

**Acesso ao Google, sem chave:** a conta de serviço do próprio Cloud Run
(`chat-diretorio@bkm-terrenos.iam.gserviceaccount.com`) assina, pela IAM Credentials, o pedido de
delegação em nome de um administrador do Workspace (`DIRETORIO_ADMIN`), e o Google devolve um token
só com o escopo `admin.directory.user.readonly` (ler usuários, nada mais), que um superadministrador
autoriza uma vez no Admin do Google. Nenhuma chave fica guardada em lugar nenhum.

A foto vem em base64 e é gravada como `data:image/jpeg;base64,...`, para o navegador mostrar sem
precisar de login no Google.

## Testes

```sh
npm test   # foto, delegação e lista com páginas, com o Google simulado
```

## Implantar (uma vez, no Cloud Shell do projeto `bkm-terrenos`)

Antes: o PR mergeado na `develop` e o SQL `supabase/migrations/20261202000300_diretorio.sql` rodado
no banco.

1. Abra o Cloud Shell: https://shell.cloud.google.com/?project=bkm-terrenos (entre com
   moises@bkm.com.br) e cole cada bloco, esperando terminar antes do próximo.

```sh
gcloud config set project bkm-terrenos
gcloud services enable admin.googleapis.com iamcredentials.googleapis.com
gcloud iam service-accounts create chat-diretorio --display-name="BKM Chat - lista do Google Workspace"
gcloud iam service-accounts add-iam-policy-binding chat-diretorio@bkm-terrenos.iam.gserviceaccount.com \
  --member=serviceAccount:chat-diretorio@bkm-terrenos.iam.gserviceaccount.com --role=roles/iam.serviceAccountTokenCreator
```

```sh
rm -rf ~/bkm-chat && git clone -b develop https://github.com/Mbekerman/bkm-chat ~/bkm-chat && cd ~/bkm-chat
ENVS=$(gcloud run services describe bkm-chat-dev --region southamerica-east1 --format=json | python3 -c "import json,sys;e={x['name']:x.get('value','') for x in json.load(sys.stdin)['spec']['template']['spec']['containers'][0].get('env',[])};print('SUPABASE_URL=%s,SUPABASE_KEY=%s'%(e['SUPABASE_URL'],e['SUPABASE_KEY']))")
gcloud run deploy chat-diretorio --source services/diretorio --region southamerica-east1 \
  --service-account chat-diretorio@bkm-terrenos.iam.gserviceaccount.com \
  --memory 512Mi --cpu 1 --min-instances 0 --max-instances 1 --timeout 120 \
  --allow-unauthenticated --set-env-vars "$ENVS,DIRETORIO_ADMIN=moises@bkm.com.br"
gcloud run services update chat-diretorio --region southamerica-east1 --no-invoker-iam-check
URL=$(gcloud run services describe chat-diretorio --region southamerica-east1 --format='value(status.url)')
gcloud run services update bkm-chat-dev --region southamerica-east1 --update-env-vars DIRETORIO_URL=$URL
gcloud iam service-accounts describe chat-diretorio@bkm-terrenos.iam.gserviceaccount.com --format='value(oauth2ClientId)'
```

   O último comando mostra um número comprido (o ID do cliente). Copie.

2. No Admin do Google (https://admin.google.com/ac/owl/domainwidedelegation), **Adicionar novo**:
   no ID do cliente, cole o número; nos escopos OAuth, cole
   `https://www.googleapis.com/auth/admin.directory.user.readonly`; **Autorizar**.
3. Na página Pessoas do chat (dev), **Atualizar do Google**. A autorização do passo 2 pode levar
   alguns minutos para valer; se der erro de delegação, tente de novo em 5 minutos.

Por que cada opção: `--max-instances 1` e uma leitura por vez bastam (é um botão do administrador);
`--no-invoker-iam-check` porque a organização recusa `allUsers` (o login do Supabase continua
exigido e o banco só aceita administrador). Atualizar o código: repetir o `gcloud run deploy`.
Produção: o mesmo `--update-env-vars DIRETORIO_URL=$URL` no serviço de produção do chat, quando
existir, com o `SUPABASE_*` dele (um serviço por banco).
