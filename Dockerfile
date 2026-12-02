# Site do BKM Chat servido por Caddy. Cloud Run: o Cloud Build usa este Dockerfile.
# O endereço e a chave publicável do Supabase não entram no build: o Caddy os põe na página
# a partir das variáveis SUPABASE_URL, SUPABASE_KEY e AMBIENTE do serviço.
FROM node:22-alpine AS build
WORKDIR /repo/apps/web
COPY apps/web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY apps/web/ ./
RUN npm run build

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
