-- Testes do cadastro central de pessoas. Cada bloco falha com raise se a regra quebrar.
insert into auth.users values
  ('00000000-0000-0000-0000-000000000001', 'Moises@bkm.com.br', '{"full_name":"Moises B","avatar_url":"http://f/1"}'),
  ('00000000-0000-0000-0000-000000000002', 'arnon.cugola@bkm.com.br', '{"full_name":"Arnon Cugola"}'),
  ('00000000-0000-0000-0000-000000000003', 'alguem@gmail.com', '{}');

create function pg_temp.como(uid text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', uid, false), set_config('role', 'authenticated', false);
$$;
create function pg_temp.admin() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', false), set_config('role', 'postgres', false);
$$;

-- 1. O administrador semeado liga o login no primeiro acesso, sem duplicar a pessoa.
select pg_temp.como('00000000-0000-0000-0000-000000000001');
do $$ declare r jsonb := pessoas.entrar(); begin
  if r->>'email' <> 'moises@bkm.com.br' or not (r->>'administrador')::boolean
     or r->'sistemas' <> '["chat"]'::jsonb or r->>'nome' <> 'Moises Bekerman' then
    raise exception 'entrar do administrador: %', r; end if;
end $$;
select pg_temp.admin();
do $$ begin
  if (select count(*) from pessoas.pessoas where email = 'moises@bkm.com.br') <> 1 then raise exception 'duplicou'; end if;
  if (select foto_url from pessoas.pessoas where email = 'moises@bkm.com.br') <> 'http://f/1' then raise exception 'foto'; end if;
end $$;

-- 2. Pessoa nova da BKM entra sem sistema e fica registrada no histórico.
select pg_temp.como('00000000-0000-0000-0000-000000000002');
do $$ declare r jsonb := pessoas.entrar(); begin
  if (r->>'administrador')::boolean or r->'sistemas' <> '[]'::jsonb then raise exception 'novo: %', r; end if;
  if pessoas.habilitado('chat') then raise exception 'novo não devia estar no chat'; end if;
end $$;

-- 3. E-mail de fora da BKM é recusado.
select pg_temp.como('00000000-0000-0000-0000-000000000003');
do $$ begin
  perform pessoas.entrar(); raise exception 'gmail entrou';
exception when insufficient_privilege then null; end $$;

-- 4. Quem não é administrador não habilita ninguém nem vê habilitações alheias.
select pg_temp.como('00000000-0000-0000-0000-000000000002');
do $$ begin
  perform pessoas.habilitar(pessoas.eu(), 'chat', true); raise exception 'analista se habilitou';
exception when insufficient_privilege then null; end $$;
do $$ begin
  if (select count(*) from pessoas.habilitacoes) <> 0 then raise exception 'viu habilitação alheia'; end if;
  if (select count(*) from pessoas.pessoas) < 2 then raise exception 'diretório devia ser visível'; end if;
end $$;
do $$ begin
  insert into pessoas.habilitacoes (pessoa_id, sistema) values (pessoas.eu(), 'chat'); raise exception 'insert direto passou';
exception when insufficient_privilege then null; end $$;

-- 5. O administrador habilita, a pessoa passa a estar no chat, e tudo fica no histórico.
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select pessoas.habilitar((select id from pessoas.pessoas where email = 'arnon.cugola@bkm.com.br'), 'chat', true);
select pessoas.habilitar((select id from pessoas.pessoas where email = 'arnon.cugola@bkm.com.br'), 'chat', true);
select pg_temp.como('00000000-0000-0000-0000-000000000002');
do $$ begin if not pessoas.habilitado('chat') then raise exception 'não habilitou'; end if; end $$;
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select pessoas.habilitar((select id from pessoas.pessoas where email = 'arnon.cugola@bkm.com.br'), 'chat', false);
select pg_temp.admin();
do $$ begin
  if (select string_agg(acao, ',' order by h.id) from pessoas.historico h join pessoas.pessoas p on p.id = h.pessoa_id
      where p.email = 'arnon.cugola@bkm.com.br') <> 'criou,habilitou,desabilitou' then
    raise exception 'histórico: %', (select string_agg(acao, ',' order by id) from pessoas.historico); end if;
end $$;

-- 6. Inclusão manual: só e-mail da BKM e sem repetir.
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select pessoas.incluir('Cecilia.Scheydegger@bkm.com.br', 'Cecília');
do $$ begin
  perform pessoas.incluir('x@gmail.com'); raise exception 'incluiu gmail';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform pessoas.incluir('cecilia.scheydegger@bkm.com.br'); raise exception 'incluiu repetido';
exception when unique_violation then null; end $$;

-- 7. Sem login, nada.
select pg_temp.admin();
set role anon;
do $$ begin
  perform 1 from pessoas.pessoas; raise exception 'anon leu';
exception when insufficient_privilege then null; end $$;
reset role;
