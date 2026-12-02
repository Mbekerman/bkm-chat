-- Testes das mensagens favoritas. Usa o canal "Busca" do 04 (Moises e Cecília; Rafael fora).
create function pg_temp.como(uid text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', uid, false), set_config('role', 'authenticated', false);
$$;
create temp table f (k text primary key, v text);
grant all on f to authenticated;

select pg_temp.como('00000000-0000-0000-0000-000000000001');
insert into f select 'canal', (select id from chat.canais where nome = 'Busca');
insert into f select 'a', chat.enviar((select v::uuid from f where k = 'canal'), 'Contrato assinado');
insert into f select 'b', chat.enviar((select v::uuid from f where k = 'canal'), 'Outra mensagem');
select chat.favoritar((select v::bigint from f where k = 'a'));
select chat.favoritar((select v::bigint from f where k = 'a'));  -- de novo não duplica
do $$
declare a bigint := (select v::bigint from f where k = 'a'); canal uuid := (select v::uuid from f where k = 'canal');
begin
  if not (select favorita from chat.v_mensagens where id = a) then raise exception 'estrela'; end if;
  if (select favorita from chat.v_mensagens where id = (select v::bigint from f where k = 'b')) then raise exception 'estrela errada'; end if;
  -- favoritas do canal, sem texto, e com texto
  if array(select id from chat.buscar('', jsonb_build_object('favoritas', true, 'canais', jsonb_build_array(canal)))) <> array[a] then raise exception 'favoritas do canal'; end if;
  if (select count(*) from chat.buscar('outra', '{"favoritas":true}')) <> 0 then raise exception 'favoritas com texto'; end if;
  if (select count(*) from chat.buscar('')) <> 0 then raise exception 'texto vazio sem favoritas'; end if;
end $$;

-- A estrela é só de quem favoritou.
select pg_temp.como('00000000-0000-0000-0000-000000000004');
do $$ begin
  if (select favorita from chat.v_mensagens where id = (select v::bigint from f where k = 'a')) then raise exception 'Cecília viu a estrela'; end if;
  if exists (select 1 from chat.favoritas) then raise exception 'Cecília leu a favorita do Moises'; end if;
  if (select count(*) from chat.buscar('', '{"favoritas":true}')) <> 0 then raise exception 'favoritas de outro'; end if;
end $$;

-- Quem não está na conversa não favorita.
select pg_temp.como('00000000-0000-0000-0000-000000000005');
do $$ begin
  perform chat.favoritar((select v::bigint from f where k = 'a')); raise exception 'Rafael favoritou';
exception when insufficient_privilege then null; end $$;

-- Tirar a estrela; apagar a mensagem tira a estrela de todos.
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select chat.favoritar((select v::bigint from f where k = 'b'));
select chat.favoritar((select v::bigint from f where k = 'a'), false);
select chat.apagar((select v::bigint from f where k = 'b'));
do $$ begin
  if exists (select 1 from chat.favoritas) then raise exception 'estrela ficou'; end if;
end $$;
