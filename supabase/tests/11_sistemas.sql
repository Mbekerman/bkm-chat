-- Chat central para sistemas: chave, tipos, objetos com quem vê e quem administra, conversa do
-- objeto que nasce na primeira mensagem (e subcanal do objeto de baixo), sincronização de membros,
-- citações e a regra de não abrir nada ao papel anon além da API.
-- u1 Moises (admin do cadastro), u4 Cecília, u5 Rafael, u7 Carla (habilitados no chat).
create function pg_temp.como(uid text) returns void language sql as $$
  select set_config('request.headers', '', false), set_config('request.jwt.claim.sub', uid, false), set_config('role', 'authenticated', false);
$$;
create function pg_temp.sistema(chave text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', false), set_config('role', 'anon', false),
         set_config('request.headers', json_build_object('x-chat-chave', chave)::text, false);
$$;
create function pg_temp.erro(sql text, estado text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'devia falhar (%): %', estado, sql;
exception when others then
  if sqlstate <> estado then raise exception 'esperava %, veio % (%): %', estado, sqlstate, sqlerrm, sql; end if;
end $$;
grant execute on function pg_temp.erro(text, text) to authenticated, anon;
create temp table e (k text primary key, v text);
grant all on e to authenticated, anon;
create function pg_temp.v(k text) returns text language sql as $$ select v from e where e.k = $1 $$;
grant execute on function pg_temp.v(text) to authenticated, anon;
create function pg_temp.p(email text) returns uuid language sql security definer as $$
  select id from pessoas.pessoas where email = $1
$$;
grant execute on function pg_temp.p(text) to authenticated, anon;

insert into auth.users values ('00000000-0000-0000-0000-000000000007', 'carla@bkm.com.br', '{"full_name":"Carla"}');
select pg_temp.como('00000000-0000-0000-0000-000000000007'); select pessoas.entrar();
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select pessoas.habilitar(pg_temp.p('carla@bkm.com.br'), 'chat', true);

-- 1. Só o administrador do cadastro cria chave; a chave errada ou revogada não entra.
select pg_temp.como('00000000-0000-0000-0000-000000000004');
select pg_temp.erro($$select chat.criar_chave('erp', 'x')$$, '42501');
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select pg_temp.erro($$select chat.criar_chave('chat', 'x')$$, '22023');
insert into e select 'kt', chat.criar_chave('terrenos', 'Terrenos dev');
insert into e select 'ke', chat.criar_chave('erp', 'ERP dev');
insert into e select 'kv', chat.criar_chave('erp', 'para revogar');
set role postgres;
insert into e select 'kvid', id from chat.chaves where resumo = encode(sha256(convert_to(pg_temp.v('kv'), 'UTF8')), 'hex');
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select chat.revogar_chave(pg_temp.v('kvid')::uuid);
select pg_temp.sistema('bkmchat_terrenos_errada');
select pg_temp.erro($$select chat.api_tipo('x', 'X')$$, '42501');
select pg_temp.sistema(pg_temp.v('kv'));
select pg_temp.erro($$select chat.api_tipo('x', 'X')$$, '42501');
-- sem chave, o anon não chega a nada do chat além da API (que recusa)
select set_config('request.headers', '', false);
select pg_temp.erro($$select chat.api_objeto('terreno', 'A1', 'A1')$$, '42501');
select pg_temp.erro($$select * from chat.mensagens$$, '42501');
select pg_temp.erro($$select * from chat.objetos$$, '42501');
do $$
declare f text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into f from pg_proc p
   where p.pronamespace = 'chat'::regnamespace and has_function_privilege('anon', p.oid, 'execute')
     and p.proname not in ('api_tipo', 'api_objeto');
  if f is not null then raise exception 'anon executa: %', f; end if;
  select string_agg(c.relname, ', ') into f from pg_class c
   where c.relnamespace = 'chat'::regnamespace and c.relkind in ('r', 'v') and has_table_privilege('anon', c.oid, 'select');
  if f is not null then raise exception 'anon lê: %', f; end if;
end $$;

-- 2. Tipos: cada sistema cuida dos seus; atalho não se repete entre sistemas.
select pg_temp.sistema(pg_temp.v('ke'));
select pg_temp.erro($$select chat.api_tipo('pedido', 'Pedido de compra', 'documento', 't', false, true)$$, '23505');
select chat.api_tipo('pedido', 'Pedido de compra', 'documento', 'pedido', false, true);
select chat.api_tipo('obra', 'Obra', null, null, true, false);
-- o ERP não cadastra objeto de tipo do Terrenos
select pg_temp.erro($$select chat.api_objeto('terreno', 'A1', 'A1')$$, '22023');
-- pedido aberto (qualquer um cita), com nome público neutro
select chat.api_objeto('pedido', '4521', '4521', 'Cimento CP-II', 'https://erp.bkm.com.br/pedidos/4521', null, null, null, null, false);

-- 3. Terrenos: terreno visto por Moises, Cecília e Rafael (Cecília administra); estudo de massa
--    embaixo dele. Carla não vê.
select pg_temp.sistema(pg_temp.v('kt'));
select chat.api_objeto('terreno', 'B200', 'B200', 'Vila Jacuí - Av. São Miguel', 'https://terrenos.exemplo/terrenos/B200',
  array['moises@bkm.com.br', 'RAFAEL.GAVA@bkm.com.br', 'fora@bkm.com.br'], array['cecilia.scheydegger@bkm.com.br']);
select chat.api_objeto('estudo_massa', 'e1', 'B200-M1', 'Estudo 1', null, null, null, 'terreno', 'B200');
select pg_temp.erro($$select chat.api_objeto('viabilidade', 'v1', 'V1', null, null, null, null, 'estudo_massa', 'e1')$$, '22023');

-- 4. A conversa só nasce quando pedida com p_criar; quem não vê não abre.
select pg_temp.como('00000000-0000-0000-0000-000000000007');
select pg_temp.erro($$select chat.canal_do_objeto('terrenos', 'terreno', 'B200')$$, '42501');
select pg_temp.como('00000000-0000-0000-0000-000000000005');
do $$ begin
  if chat.canal_do_objeto('terrenos', 'terreno', 'B200') is not null then raise exception 'nasceu sem mensagem'; end if;
end $$;
-- abrir o estudo cria a do terreno e o subcanal do estudo
insert into e select 'sub', chat.canal_do_objeto('terrenos', 'estudo_massa', 'e1', true);
insert into e select 'can', chat.canal_do_objeto('terrenos', 'terreno', 'B200');
do $$
declare c record; n int;
begin
  select * into c from chat.canais where id = pg_temp.v('sub')::uuid;
  if c.pai_id <> pg_temp.v('can')::uuid or c.objeto_id <> 'e1' or c.nome <> 'Estudo de massa B200-M1 · Estudo 1' then
    raise exception 'subcanal: %', row_to_json(c);
  end if;
  select count(*) into n from chat.membros where canal_id = pg_temp.v('sub')::uuid;
  if n <> 3 then raise exception 'membros do subcanal: %', n; end if;
end $$;
set role postgres;
do $$
declare r record;
begin
  select string_agg(p.email || ':' || m.papel || ':' || m.na_barra, ' ' order by p.email) as s into r
    from chat.membros m join pessoas.pessoas p on p.id = m.pessoa_id where m.canal_id = pg_temp.v('can')::uuid;
  if r.s <> 'cecilia.scheydegger@bkm.com.br:admin:false moises@bkm.com.br:membro:false rafael.gava@bkm.com.br:membro:false' then
    raise exception 'membros do canal: %', r.s;
  end if;
end $$;

-- 5. O sistema muda a lista: Rafael sai, Moises vira administrador, Cecília deixa de ser; Carla,
--    que a administradora chamou só no chat, fica. O nome acompanha o objeto.
select pg_temp.como('00000000-0000-0000-0000-000000000004');
select chat.convidar(pg_temp.v('can')::uuid, array[pg_temp.p('carla@bkm.com.br')]);
select pg_temp.sistema(pg_temp.v('kt'));
select chat.api_objeto('terreno', 'B200', 'B200', 'Vila Jacuí', null,
  array['cecilia.scheydegger@bkm.com.br'], array['moises@bkm.com.br']);
set role postgres;
do $$
declare r record;
begin
  select string_agg(p.email || ':' || m.papel || ':' || m.origem, ' ' order by p.email) as s into r
    from chat.membros m join pessoas.pessoas p on p.id = m.pessoa_id where m.canal_id = pg_temp.v('sub')::uuid;
  if r.s <> 'carla@bkm.com.br:membro:convite cecilia.scheydegger@bkm.com.br:membro:sistema moises@bkm.com.br:admin:sistema' then
    raise exception 'depois da lista nova: %', r.s;
  end if;
  if (select nome from chat.canais where id = pg_temp.v('can')::uuid) <> 'Terreno B200 · Vila Jacuí' then
    raise exception 'nome não acompanhou';
  end if;
end $$;

-- 6. Citações: quem vê cita o terreno; quem não vê, não; o pedido aberto todos citam. A vista
--    mostra o rótulo, o nome público e o endereço; o encaminhar leva a citação.
select pg_temp.como('00000000-0000-0000-0000-000000000007');
do $$ begin
  if exists (select 1 from chat.buscar_citaveis('terrenos', 'terreno', 'b20')) then raise exception 'Carla, só no chat, não cita'; end if;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000000005');
do $$ begin
  if exists (select 1 from chat.buscar_citaveis('terrenos', 'terreno', '')) then raise exception 'Rafael não vê mais o terreno'; end if;
  if (select rotulo from chat.buscar_citaveis('erp', 'pedido', 'cimento')) <> 'Pedido de compra 4521' then raise exception 'busca pelo nome'; end if;
  if not exists (select 1 from chat.tipos_citaveis() where atalho = 'pedido') then raise exception 'tipos'; end if;
end $$;
select pg_temp.erro(format($$select chat.enviar(%L, 'olha o Terreno B200', '{}', null, null, '[]', null,
  '[{"sistema":"terrenos","tipo":"terreno","id":"B200"}]')$$, pg_temp.v('can')), '42501');
select pg_temp.como('00000000-0000-0000-0000-000000000001');
insert into e select 'm1', chat.enviar(pg_temp.v('can')::uuid, 'Terreno B200 e Pedido de compra 4521', '{}', null, null, '[]', null,
  '[{"sistema":"terrenos","tipo":"terreno","id":"B200"},{"sistema":"erp","tipo":"pedido","id":"4521"}]');
insert into e select 'ind', chat.abrir_conversa(array[pg_temp.p('rafael.gava@bkm.com.br')]);
select chat.encaminhar(array[pg_temp.v('m1')::bigint], array[pg_temp.v('ind')::uuid]);
select pg_temp.como('00000000-0000-0000-0000-000000000005');
do $$
declare c jsonb;
begin
  select citacoes into c from chat.v_mensagens where canal_id = pg_temp.v('ind')::uuid order by id desc limit 1;
  if jsonb_array_length(c) <> 2 or c->0->>'rotulo' <> 'Pedido de compra 4521' or c->1->>'nome' <> 'Vila Jacuí'
     or c->0->>'url' <> 'https://erp.bkm.com.br/pedidos/4521' then
    raise exception 'citações: %', c;
  end if;
end $$;
-- 7. Inativo arquiva a conversa e os subcanais; ativo desarquiva.
select pg_temp.sistema(pg_temp.v('kt'));
select chat.api_objeto('terreno', 'B200', 'B200', 'Vila Jacuí', null, null, null, null, null, true, false);
set role postgres;
do $$ begin
  if exists (select 1 from chat.canais where id in (pg_temp.v('can')::uuid, pg_temp.v('sub')::uuid) and arquivado_em is null) then
    raise exception 'não arquivou';
  end if;
end $$;
select pg_temp.sistema(pg_temp.v('kt'));
select chat.api_objeto('terreno', 'B200', 'B200', 'Vila Jacuí');
set role postgres;
do $$ begin
  if exists (select 1 from chat.canais where id = pg_temp.v('can')::uuid and arquivado_em is not null) then raise exception 'não desarquivou'; end if;
end $$;
select set_config('request.headers', '', false);
