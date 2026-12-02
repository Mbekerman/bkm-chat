-- Testes da lista do Google Workspace (pessoas.sincronizar_diretorio).
-- u1 Moises é administrador do cadastro; u4 Cecília não é.
create function pg_temp.como(uid text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', uid, false), set_config('role', 'authenticated', false);
$$;
create function pg_temp.admin() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', false), set_config('role', 'postgres', false);
$$;

-- 1. Quem não é administrador não sincroniza.
select pg_temp.como('00000000-0000-0000-0000-000000000004');
do $$ begin
  perform pessoas.sincronizar_diretorio('[{"email":"novo@bkm.com.br"}]'); raise exception 'não-admin sincronizou';
exception when insufficient_privilege then null; end $$;

-- 2. O administrador traz pessoas novas, atualiza nome e foto, ignora e-mail de fora e foto estranha,
--    e desativa quem está suspenso no Google.
select pg_temp.como('00000000-0000-0000-0000-000000000001');
do $$ declare r jsonb; begin
  r := pessoas.sincronizar_diretorio('[
    {"email":"Joao.Silva@bkm.com.br","nome":"João Silva","foto":"data:image/jpeg;base64,AAAA"},
    {"email":"cecilia.scheydegger@bkm.com.br","nome":"Cecília S.","foto":"https://lh3.googleusercontent.com/x"},
    {"email":"bruna@bkm.com.br","suspenso":true},
    {"email":"suspenso.novo@bkm.com.br","suspenso":true},
    {"email":"x@gmail.com","nome":"Fora"},
    {"email":"maria@bkm.com.br","nome":"Maria","foto":"javascript:alert(1)"}
  ]');
  if r <> '{"novas":2,"atualizadas":1,"desativadas":1,"fora_do_dominio":1}'::jsonb then raise exception 'resultado: %', r; end if;
end $$;
select pg_temp.admin();
do $$ begin
  if (select origem || '|' || nome || '|' || foto_url from pessoas.pessoas where email = 'joao.silva@bkm.com.br')
     <> 'workspace|João Silva|data:image/jpeg;base64,AAAA' then raise exception 'pessoa nova'; end if;
  if exists (select 1 from pessoas.habilitacoes h join pessoas.pessoas p on p.id = h.pessoa_id where p.email = 'joao.silva@bkm.com.br')
     then raise exception 'pessoa nova não devia ter sistema'; end if;
  if (select nome || '|' || foto_url from pessoas.pessoas where email = 'cecilia.scheydegger@bkm.com.br')
     <> 'Cecília S.|https://lh3.googleusercontent.com/x' then raise exception 'atualizou'; end if;
  if (select ativo from pessoas.pessoas where email = 'bruna@bkm.com.br') then raise exception 'suspensa ativa'; end if;
  if exists (select 1 from pessoas.pessoas where email in ('suspenso.novo@bkm.com.br', 'x@gmail.com')) then raise exception 'entrou quem não devia'; end if;
  if (select foto_url from pessoas.pessoas where email = 'maria@bkm.com.br') is not null then raise exception 'foto estranha'; end if;
end $$;

-- 3. Sem nome nem foto no Google, o que já existe fica.
select pg_temp.como('00000000-0000-0000-0000-000000000001');
do $$ declare r jsonb; begin
  r := pessoas.sincronizar_diretorio('[{"email":"joao.silva@bkm.com.br"}]');
  if (r->>'atualizadas')::int <> 0 then raise exception 'mexeu sem dado: %', r; end if;
end $$;
select pg_temp.admin();
do $$ begin
  if (select nome from pessoas.pessoas where email = 'joao.silva@bkm.com.br') <> 'João Silva' then raise exception 'apagou nome'; end if;
end $$;
