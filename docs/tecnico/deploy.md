# Deploy

O site é uma imagem Docker (`Dockerfile`: build do Vite e Caddy). O endereço e a chave publicável do Supabase não entram no build: o Caddy os põe nas metas da página a partir das variáveis do serviço.

| Variável | Desenvolvimento | Produção |
| --- | --- | --- |
| `SUPABASE_URL` | `https://zwxvmotxnjvnoigroqds.supabase.co` | a definir |
| `SUPABASE_KEY` | chave publicável (`sb_publishable_…`) do `bkm_dev` | a definir |
| `AMBIENTE` | `dev` (mostra o selo "Dev") | vazio |
| `GOOGLE_MAPS_KEY` | a chave "BKM Terrenos Maps" do projeto bkm-terrenos (a mesma do `terrenos-web`, com a Maps Static API); o endereço do serviço precisa estar na lista de sites da chave, um a um | a mesma, com o endereço da produção na lista |

## Serviços no Cloud Run (a criar pelo Moises)

Projeto `bkm-terrenos`, região `southamerica-east1`, porta 8080, acesso público, 0 a 2 instâncias:

- `bkm-chat-dev`, gatilho do Cloud Build no push da `develop`.
- `bkm-chat`, gatilho no push da `main`.
- `chat-diretorio` (`services/diretorio`): lê a lista do Google Workspace para a página Pessoas. Implantado à mão pelo Cloud Shell, com a conta de serviço `chat-diretorio@` e a delegação no Admin do Google; passo a passo no `services/diretorio/README.md`. O site o alcança em `/diretorio/*` pela variável `DIRETORIO_URL` (sem ela, o botão avisa que o serviço não está ligado).

## Login Google no Supabase

No projeto do banco, Authentication › URL Configuration › Redirect URLs, acrescentar o endereço do serviço (e `http://localhost:5174/**` para o `npm run dev`). O provedor Google usa o mesmo app OAuth "Interno" do Terrenos.
