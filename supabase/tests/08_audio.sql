-- Áudio: a prévia da barra diz "Áudio". u1 Moises.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false), set_config('role', 'authenticated', false);
create temp table y (k text primary key, v text);
insert into y select 'c', chat.criar_canal('Canal do áudio');
insert into storage.objects (bucket_id, name, metadata)
select 'chat-anexos', v || '/a_audio.webm', '{"mimetype":"audio/webm","size":3000}' from y;
select chat.enviar((select v::uuid from y), null, '{}', null, null,
  jsonb_build_array(jsonb_build_object('caminho', (select v from y) || '/a_audio.webm', 'nome', 'Áudio.webm')));
do $$ begin
  if (select ultima_texto from chat.minhas_conversas() where id = (select v::uuid from y)) <> 'Áudio' then raise exception 'prévia do áudio'; end if;
  if (select count(*) from chat.conteudo((select v::uuid from y), 'arquivos')) <> 1 then raise exception 'áudio em Arquivos'; end if;
end $$;
reset role;
