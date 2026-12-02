# Deploy

O site é uma imagem Docker (`Dockerfile`: build do Vite e Caddy). O endereço e a chave publicável do Supabase não entram no build: o Caddy os põe nas metas da página a partir das variáveis do serviço.

| Variável | Desenvolvimento | Produção |
| --- | --- | --- |
| `SUPABASE_URL` | `https://zwxvmotxnjvnoigroqds.supabase.co` | a definir |
| `SUPABASE_KEY` | chave publicável (`sb_publishable_…`) do `bkm_dev` | a definir |
| `AMBIENTE` | `dev` (mostra o selo "Dev") | vazio |

## Serviços no Cloud Run (a criar pelo Moises)

Projeto `bkm-terrenos`, região `southamerica-east1`, porta 8080, acesso público, 0 a 2 instâncias:

- `bkm-chat-dev`, gatilho do Cloud Build no push da `develop`.
- `bkm-chat`, gatilho no push da `main`.

## Login Google no Supabase

No projeto do banco, Authentication › URL Configuration › Redirect URLs, acrescentar o endereço do serviço (e `http://localhost:5174/**` para o `npm run dev`). O provedor Google usa o mesmo app OAuth "Interno" do Terrenos.
