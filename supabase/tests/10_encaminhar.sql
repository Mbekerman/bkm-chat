-- Encaminhar: várias mensagens para várias conversas, cópia de anexos e localização, aviso
-- "Encaminhada" só quando o primeiro autor não é quem encaminha. u1 Moises, u4 Cecília, u5 Rafael.
create function pg_temp.como(uid text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', uid, false), set_config('role', 'authenticated', false);
$$;
create function pg_temp.erro(sql text, estado text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'devia falhar (%): %', estado, sql;
exception when others then
  if sqlstate <> estado then raise exception 'esperava %, veio % (%): %', estado, sqlstate, sqlerrm, sql; end if;
end $$;
grant execute on function pg_temp.erro(text, text) to authenticated;
create temp table e (k text primary key, v text);
grant all on e to authenticated;
insert into e select 'moises', id from pessoas.pessoas where email = 'moises@bkm.com.br';
insert into e select 'cecilia', id from pessoas.pessoas where email = 'cecilia.scheydegger@bkm.com.br';
insert into e select 'rafael', id from pessoas.pessoas where email = 'rafael.gava@bkm.com.br';
create function pg_temp.v(k text) returns text language sql as $$ select v from e where e.k = $1 $$;
grant execute on function pg_temp.v(text) to authenticated;

-- Moises conversa com a Cecília (A) e tem um canal com o Rafael (C)
select pg_temp.como('00000000-0000-0000-0000-000000000001');
insert into e select 'A', chat.abrir_conversa(array[pg_temp.v('cecilia')::uuid]);
insert into e select 'C', chat.criar_canal('Canal do encaminhar', null, array[pg_temp.v('rafael')::uuid]);
select pg_temp.como('00000000-0000-0000-0000-000000000004');
insert into e select 'ce', chat.enviar(pg_temp.v('A')::uuid, 'Proposta do vendedor: 3 milhões');
select pg_temp.como('00000000-0000-0000-0000-000000000001');
insert into storage.objects (bucket_id, name, metadata)
select 'chat-anexos', pg_temp.v('A') || '/f1_planta.pdf', '{"mimetype":"application/pdf","size":10}';
insert into e select 'mo', chat.enviar(pg_temp.v('A')::uuid, 'Minha resposta', '{}', null, null,
  jsonb_build_array(jsonb_build_object('caminho', pg_temp.v('A') || '/f1_planta.pdf', 'nome', 'Planta.pdf')),
  '{"lat": -23.5, "lng": -46.6, "precisao": 10}'::jsonb);
-- encaminha as duas (fora de ordem no pedido) para o canal: entram na ordem em que foram escritas
do $$ begin
  if chat.encaminhar(array[pg_temp.v('mo')::bigint, pg_temp.v('ce')::bigint], array[pg_temp.v('C')::uuid]) <> 2 then
    raise exception 'contagem';
  end if;
end $$;
insert into e select 'c1', min(id) from chat.mensagens where canal_id = pg_temp.v('C')::uuid;
insert into e select 'c2', max(id) from chat.mensagens where canal_id = pg_temp.v('C')::uuid;
do $$
declare a record; b record;
begin
  select * into a from chat.v_mensagens where id = pg_temp.v('c1')::bigint;
  select * into b from chat.v_mensagens where id = pg_temp.v('c2')::bigint;
  if a.texto <> 'Proposta do vendedor: 3 milhões' or not a.encaminhada or a.autor_id <> pg_temp.v('moises')::uuid then
    raise exception 'cópia da Cecília: % %', a.texto, a.encaminhada;
  end if;
  if b.texto <> 'Minha resposta' or b.encaminhada then raise exception 'a própria mensagem não leva aviso'; end if;
  if jsonb_array_length(b.anexos) <> 1 or b.anexos->0->>'nome' <> 'Planta.pdf' or (b.local->>'lat')::numeric <> -23.5 then
    raise exception 'anexo ou local não foram junto: % %', b.anexos, b.local;
  end if;
end $$;
-- não se edita a encaminhada de outra pessoa; a própria, sim
select pg_temp.erro(format($$select chat.editar(%s, 'mudei')$$, pg_temp.v('c1')), '22023');
select chat.editar(pg_temp.v('c2')::bigint, 'Minha resposta, revista');
-- o Rafael, no canal e fora da conversa A, abre o arquivo e não pode encaminhar da A
select pg_temp.como('00000000-0000-0000-0000-000000000005');
do $$ begin
  if (select count(*) from storage.objects where name = pg_temp.v('A') || '/f1_planta.pdf') <> 1 then
    raise exception 'Rafael não abre o anexo encaminhado';
  end if;
end $$;
select pg_temp.erro(format($$select chat.encaminhar(array[%s]::bigint[], array[%L]::uuid[])$$, pg_temp.v('ce'), pg_temp.v('C')), 'P0002');
-- nem para uma conversa onde não está
select pg_temp.erro(format($$select chat.encaminhar(array[%s]::bigint[], array[%L]::uuid[])$$, pg_temp.v('c2'), pg_temp.v('A')), '42501');
-- o Rafael encaminha a mensagem do Moises para conversa com ele: vai com o aviso
insert into e select 'R', chat.abrir_conversa(array[pg_temp.v('moises')::uuid]);
select chat.encaminhar(array[pg_temp.v('c2')::bigint], array[pg_temp.v('R')::uuid]);
insert into e select 'r1', max(id) from chat.mensagens where canal_id = pg_temp.v('R')::uuid;
do $$ begin
  if not (select encaminhada from chat.v_mensagens where id = pg_temp.v('r1')::bigint) then raise exception 'Rafael sem aviso'; end if;
end $$;
-- de volta ao Moises, que escreveu primeiro: sem aviso
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select chat.encaminhar(array[pg_temp.v('r1')::bigint], array[pg_temp.v('C')::uuid]);
do $$ begin
  if (select encaminhada from chat.v_mensagens where id = (select max(id) from chat.mensagens where canal_id = pg_temp.v('C')::uuid)) then
    raise exception 'voltou ao primeiro autor com aviso';
  end if;
  if (select ultima_texto from chat.minhas_conversas() where id = pg_temp.v('C')::uuid) <> 'Minha resposta, revista' then
    raise exception 'prévia da encaminhada';
  end if;
end $$;
-- apagada não se encaminha; lista vazia é recusada
select chat.apagar(pg_temp.v('mo')::bigint);
select pg_temp.erro(format($$select chat.encaminhar(array[%s]::bigint[], array[%L]::uuid[])$$, pg_temp.v('mo'), pg_temp.v('C')), '22023');
select pg_temp.erro(format($$select chat.encaminhar('{}'::bigint[], array[%L]::uuid[])$$, pg_temp.v('C')), '22023');
reset role;
