-- Testes da busca de mensagens (chat.buscar). Moises (u1) e Cecília (u4) no canal; Rafael (u5) fora.
create function pg_temp.como(uid text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', uid, false), set_config('role', 'authenticated', false);
$$;
create function pg_temp.p(email text) returns uuid language sql as $$
  select id from pessoas.pessoas where email = $1
$$;
grant execute on function pg_temp.p(text) to authenticated;
create temp table b (k text primary key, v text);
grant all on b to authenticated;

select pg_temp.como('00000000-0000-0000-0000-000000000001');
insert into b select 'canal', chat.criar_canal('Busca', null, array[pg_temp.p('cecilia.scheydegger@bkm.com.br')]);
insert into b select 'sub', chat.criar_subcanal((select v::uuid from b where k = 'canal'), 'Estudos');
insert into b select 'm1', chat.enviar((select v::uuid from b where k = 'canal'), 'Estudo de Viabilidade do A123 aprovado');
insert into b select 'm2', chat.enviar((select v::uuid from b where k = 'sub'), 'A viabilidade técnica da Sabesp chegou: https://x.com/a', array[pg_temp.p('cecilia.scheydegger@bkm.com.br')]);
insert into b select 'm3', chat.enviar((select v::uuid from b where k = 'canal'), 'Mensagem que será apagada sobre viabilidade');
select chat.apagar((select v::bigint from b where k = 'm3'));
insert into b select 'm4', chat.enviar((select v::uuid from b where k = 'canal'), 'texto antigo');
select chat.editar((select v::bigint from b where k = 'm4'), 'texto novo');
select pg_temp.como('00000000-0000-0000-0000-000000000004');
insert into b select 'r1', chat.enviar((select v::uuid from b where k = 'canal'), 'Concordo com a VIABILIDADE', '{}', null, (select v::bigint from b where k = 'm1'));

select pg_temp.como('00000000-0000-0000-0000-000000000001');
do $$
declare n int; ids bigint[];
  canal uuid := (select v::uuid from b where k = 'canal');
  m1 bigint := (select v::bigint from b where k = 'm1'); m2 bigint := (select v::bigint from b where k = 'm2');
  r1 bigint := (select v::bigint from b where k = 'r1');
begin
  -- sem acento, sem maiúsculas, pela metade, em qualquer ordem; a apagada não aparece
  ids := array(select id from chat.buscar('viab') order by id);
  if ids <> array[m1, m2, r1] then raise exception 'viab: %', ids; end if;
  if (select count(*) from chat.buscar('tecnica sabesp')) <> 1 then raise exception 'sem acento'; end if;
  if (select count(*) from chat.buscar('sabesp viabilidade')) <> 1 then raise exception 'ordem das palavras'; end if;
  if (select count(*) from chat.buscar('a')) <> 0 then raise exception 'uma letra'; end if;
  if (select count(*) from chat.buscar('100%')) <> 0 then raise exception 'curinga'; end if;
  -- editada: só o texto atual
  if (select count(*) from chat.buscar('antigo')) <> 0 or (select count(*) from chat.buscar('novo')) <> 1 then raise exception 'editada'; end if;
  -- filtros
  if (select count(*) from chat.buscar('viab', jsonb_build_object('canais', jsonb_build_array(canal)))) <> 2 then raise exception 'canal'; end if;
  if (select count(*) from chat.buscar('viab', jsonb_build_object('canais', jsonb_build_array(canal), 'subcanais', true))) <> 3 then raise exception 'subcanais'; end if;
  if array(select id from chat.buscar('viab', jsonb_build_object('fio', m1)) order by id) <> array[m1, r1] then raise exception 'fio'; end if;
  if array(select id from chat.buscar('viab', jsonb_build_object('de', jsonb_build_array(pg_temp.p('cecilia.scheydegger@bkm.com.br'))))) <> array[r1] then raise exception 'de'; end if;
  if array(select id from chat.buscar('viab', jsonb_build_object('menciona', jsonb_build_array(pg_temp.p('cecilia.scheydegger@bkm.com.br'))))) <> array[m2] then raise exception 'menciona'; end if;
  if array(select id from chat.buscar('viab', '{"tipo":"thread"}')) <> array[r1] then raise exception 'thread'; end if;
  if array(select id from chat.buscar('viab', '{"tipo":"link"}')) <> array[m2] then raise exception 'link'; end if;
  if (select count(*) from chat.buscar('viab', '{"onde":["conversas"]}')) <> 0 then raise exception 'onde'; end if;
  if (select count(*) from chat.buscar('viab', '{"onde":["canais","conversas"]}')) <> 3 then raise exception 'onde vários'; end if;
  -- vários lugares: o canal e o subcanal escolhidos um a um
  if (select count(*) from chat.buscar('viab', jsonb_build_object('canais', jsonb_build_array(canal, (select v from b where k = 'sub'))))) <> 3 then raise exception 'canais vários'; end if;
  if (select count(*) from chat.buscar('viab', jsonb_build_object('canais', jsonb_build_array((select v from b where k = 'sub'))))) <> 1 then raise exception 'só o sub'; end if;
  if (select count(*) from chat.buscar('viab', '{"desde":"2999-01-01"}')) <> 0 then raise exception 'desde'; end if;
  if array(select id from chat.buscar('viab', '{"ordem":"recentes"}')) <> array[r1, m2, m1] then raise exception 'recentes'; end if;
  -- não lidas: a resposta da Cecília na thread da mensagem do Moises
  if array(select id from chat.buscar('viab', '{"nao_lidas":true}')) <> array[r1] then raise exception 'não lidas'; end if;
  -- arquivado fica de fora por padrão
  perform chat.arquivar(canal);
  if (select count(*) from chat.buscar('viab')) <> 0 then raise exception 'arquivado apareceu'; end if;
  if (select count(*) from chat.buscar('viab', '{"arquivados":true}')) <> 3 then raise exception 'arquivados'; end if;
  perform chat.arquivar(canal, false);
end $$;

-- Quem não está na conversa não acha nada; anônimo nem chama.
select pg_temp.como('00000000-0000-0000-0000-000000000005');
do $$ begin
  if (select count(*) from chat.buscar('viab')) <> 0 then raise exception 'quem não está achou'; end if;
end $$;
select set_config('role', 'anon', false);
do $$ begin
  perform chat.buscar('viab'); raise exception 'anon buscou';
exception when insufficient_privilege then null; end $$;
