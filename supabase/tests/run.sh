#!/usr/bin/env bash
# Sobe um Postgres 16 temporário, aplica a base do Supabase, as migrations e os testes.
set -euo pipefail
cd "$(dirname "$0")/../.."
BIN=${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
DIR=$(mktemp -d)
PORTA=${PG_PORTA:-54329}
trap '"$BIN/pg_ctl" -D "$DIR/dados" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
"$BIN/initdb" -D "$DIR/dados" -U postgres -A trust >/dev/null
"$BIN/pg_ctl" -D "$DIR/dados" -o "-p $PORTA -k $DIR -c listen_addresses=''" -l "$DIR/log" -w start >/dev/null
P=("$BIN/psql" -h "$DIR" -p "$PORTA" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${P[@]}" -f supabase/tests/base_supabase.sql
for m in supabase/migrations/*.sql; do echo "migration: $m"; "${P[@]}" -f "$m"; done
for t in supabase/tests/[0-9]*.sql; do echo "teste: $t"; "${P[@]}" -o /dev/null -f "$t"; done
echo "Tudo certo."
