-- Testes dos anexos. Canal "Busca" do 04 (Moises e Cecília; Rafael fora).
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
create temp table x (k text primary key, v text);
grant all on x to authenticated;
insert into x select 'canal', (select id from chat.canais where nome = 'Busca');

-- Moises sobe dois arquivos na pasta da conversa; Rafael (fora) não sobe nem lê.
select pg_temp.como('00000000-0000-0000-0000-000000000001');
insert into x select 'outro', chat.criar_canal('Outro anexo');
insert into storage.objects (bucket_id, name, metadata)
select 'chat-anexos', v || '/a1_planta.pdf', '{"mimetype":"application/pdf","size":1234}' from x where k = 'canal';
insert into storage.objects (bucket_id, name, metadata)
select 'chat-anexos', v || '/a2_foto.jpg', '{"mimetype":"image/jpeg","size":999}' from x where k = 'canal';
select pg_temp.como('00000000-0000-0000-0000-000000000005');
select pg_temp.erro(format($$insert into storage.objects (bucket_id, name) values ('chat-anexos', %L)$$, (select v from x where k = 'canal') || '/r_x.pdf'), '42501');
select pg_temp.erro($$insert into storage.objects (bucket_id, name) values ('chat-anexos', 'nao-e-uuid/x.pdf')$$, '42501');
do $$ begin if exists (select 1 from storage.objects) then raise exception 'Rafael viu arquivo'; end if; end $$;

-- Cecília ainda não vê os arquivos (sem mensagem); depois do envio, vê.
select pg_temp.como('00000000-0000-0000-0000-000000000004');
do $$ begin if exists (select 1 from storage.objects) then raise exception 'arquivo solto visível'; end if; end $$;
-- e não usa o arquivo de outra pessoa
select pg_temp.erro(format($$select chat.enviar(%L, '', '{}', null, null, %L::jsonb)$$, (select v from x where k = 'canal'),
  jsonb_build_array(jsonb_build_object('caminho', (select v from x where k = 'canal') || '/a1_planta.pdf'))), '22023');

select pg_temp.como('00000000-0000-0000-0000-000000000001');
-- arquivo de outra pasta não entra; vazio sem anexo é recusado
select pg_temp.erro(format($$select chat.enviar(%L, '', '{}', null, null, %L::jsonb)$$, (select v from x where k = 'outro'),
  jsonb_build_array(jsonb_build_object('caminho', (select v from x where k = 'canal') || '/a1_planta.pdf'))), '22023');
select pg_temp.erro(format($$select chat.enviar(%L, '  ')$$, (select v from x where k = 'canal')), '22023');
insert into x select 'msg', chat.enviar((select v::uuid from x where k = 'canal'), '', '{}', null, null,
  jsonb_build_array(jsonb_build_object('caminho', (select v from x where k = 'canal') || '/a1_planta.pdf', 'nome', 'Planta.pdf'),
                    jsonb_build_object('caminho', (select v from x where k = 'canal') || '/a2_foto.jpg', 'largura', 800, 'altura', 600)));
-- o mesmo arquivo não entra em duas mensagens
select pg_temp.erro(format($$select chat.enviar(%L, 'de novo', '{}', null, null, %L::jsonb)$$, (select v from x where k = 'canal'),
  jsonb_build_array(jsonb_build_object('caminho', (select v from x where k = 'canal') || '/a1_planta.pdf'))), '22023');
do $$ declare an jsonb; begin
  select anexos into an from chat.v_mensagens where id = (select v::bigint from x where k = 'msg');
  if jsonb_array_length(an) <> 2 or an->0->>'nome' <> 'Planta.pdf' or an->0->>'tipo' <> 'application/pdf'
     or (an->0->>'tamanho')::int <> 1234 or (an->1->>'largura')::int <> 800 then raise exception 'anexos: %', an; end if;
  if (select ultima_texto from chat.minhas_conversas() where nome = 'Busca') <> 'Anexos' then raise exception 'prévia'; end if;
end $$;

select pg_temp.como('00000000-0000-0000-0000-000000000004');
do $$ begin
  if (select count(*) from storage.objects) <> 2 then raise exception 'Cecília não vê os arquivos'; end if;
  if (select count(*) from chat.anexos) <> 2 then raise exception 'Cecília não vê os anexos'; end if;
end $$;

-- Apagada: some para a Cecília; quem enviou ainda tem o arquivo.
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select chat.apagar((select v::bigint from x where k = 'msg'));
select pg_temp.como('00000000-0000-0000-0000-000000000004');
do $$ begin
  if exists (select 1 from storage.objects) or exists (select 1 from chat.anexos) then raise exception 'apagada ainda visível'; end if;
  if (select anexos from chat.v_mensagens where id = (select v::bigint from x where k = 'msg')) <> '[]' then raise exception 'anexos na apagada'; end if;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000000001');
do $$ begin if (select count(*) from storage.objects) <> 2 then raise exception 'dono perdeu o arquivo'; end if; end $$;

-- Canal arquivado não recebe arquivo.
select chat.arquivar((select v::uuid from x where k = 'canal'));
select pg_temp.erro(format($$insert into storage.objects (bucket_id, name) values ('chat-anexos', %L)$$, (select v from x where k = 'canal') || '/z.pdf'), '42501');
select chat.arquivar((select v::uuid from x where k = 'canal'), false);
