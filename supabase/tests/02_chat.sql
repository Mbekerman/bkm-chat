-- Testes das conversas. Usa as pessoas do 01 e cria mais duas habilitadas e uma não habilitada.
-- u1 Moises (admin do cadastro, habilitado), u2 Arnon (desabilitado no fim do 01), u4 Cecília, u5 Rafael, u6 Bruna
insert into auth.users values
  ('00000000-0000-0000-0000-000000000004', 'cecilia.scheydegger@bkm.com.br', '{"full_name":"Cecília Scheydegger"}'),
  ('00000000-0000-0000-0000-000000000005', 'rafael.gava@bkm.com.br', '{"full_name":"Rafael Gava"}'),
  ('00000000-0000-0000-0000-000000000006', 'bruna@bkm.com.br', '{"full_name":"Bruna"}');

create function pg_temp.como(uid text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', uid, false), set_config('role', 'authenticated', false);
$$;
create function pg_temp.admin() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', false), set_config('role', 'postgres', false);
$$;
create function pg_temp.p(email text) returns uuid language sql as $$
  select id from pessoas.pessoas where email = $1
$$;
create function pg_temp.erro(sql text, estado text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'devia falhar (%): %', estado, sql;
exception when others then
  if sqlstate <> estado then raise exception 'esperava %, veio % (%): %', estado, sqlstate, sqlerrm, sql; end if;
end $$;
grant execute on function pg_temp.p(text), pg_temp.erro(text, text) to authenticated, anon;

select pg_temp.como('00000000-0000-0000-0000-000000000004'); select pessoas.entrar();
select pg_temp.como('00000000-0000-0000-0000-000000000005'); select pessoas.entrar();
select pg_temp.como('00000000-0000-0000-0000-000000000006'); select pessoas.entrar();
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select pessoas.habilitar(pg_temp.p('cecilia.scheydegger@bkm.com.br'), 'chat', true);
select pessoas.habilitar(pg_temp.p('bruna@bkm.com.br'), 'chat', true);

-- 1. Quem não está habilitado no chat não cria nada; convidar quem não está habilitado é recusado.
select pg_temp.como('00000000-0000-0000-0000-000000000002');
select pg_temp.erro($$select chat.criar_canal('x')$$, '42501');
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select pg_temp.erro(format($$select chat.criar_canal('x', null, array[%L]::uuid[])$$, pg_temp.p('arnon.cugola@bkm.com.br')), '22023');

-- 2. Canal: quem cria é admin; convidados são membros; subcanal herda os membros e convite novo
--    entra em todos os subcanais.
create temp table ids (k text primary key, v text);
grant all on ids to authenticated;
insert into ids select 'geral', chat.criar_canal('Geral', 'Conversa da empresa', array[pg_temp.p('cecilia.scheydegger@bkm.com.br')]);
insert into ids select 'sub', chat.criar_subcanal((select v::uuid from ids where k = 'geral'), 'Avisos');
select pg_temp.erro(format($$select chat.criar_subcanal(%L, 'avisos')$$, (select v from ids where k = 'geral')), '23505');
select pg_temp.erro(format($$select chat.criar_subcanal(%L, 'Neto')$$, (select v from ids where k = 'sub')), '22023');
do $$ begin
  if (select count(*) from chat.membros where canal_id = (select v::uuid from ids where k = 'sub')) <> 2 then
    raise exception 'subcanal não herdou os membros'; end if;
  if (select papel from chat.membros where canal_id = (select v::uuid from ids where k = 'sub') and pessoa_id = pessoas.eu()) <> 'admin' then raise exception 'papel no sub'; end if;
end $$;
-- Cecília (membro) não convida no canal; Moises convida a Bruna, que entra no subcanal também.
select pg_temp.como('00000000-0000-0000-0000-000000000004');
select pg_temp.erro(format($$select chat.convidar(%L, array[%L]::uuid[])$$, (select v from ids where k = 'geral'), pg_temp.p('bruna@bkm.com.br')), '42501');
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select chat.convidar((select v::uuid from ids where k = 'geral'), array[pg_temp.p('bruna@bkm.com.br')]);
select pg_temp.erro(format($$select chat.convidar(%L, array[%L]::uuid[])$$, (select v from ids where k = 'sub'), pg_temp.p('rafael.gava@bkm.com.br')), '22023');
do $$ begin
  if not exists (select 1 from chat.membros where canal_id = (select v::uuid from ids where k = 'sub') and pessoa_id = pg_temp.p('bruna@bkm.com.br')) then
    raise exception 'convite não chegou ao subcanal'; end if;
end $$;

-- 3. Quem não está no canal não lê nada dele (Rafael está habilitado? ainda não: habilita e confere).
select pessoas.habilitar(pg_temp.p('rafael.gava@bkm.com.br'), 'chat', true);
select chat.enviar((select v::uuid from ids where k = 'geral'), 'Bom dia, @Cecília', array[pg_temp.p('cecilia.scheydegger@bkm.com.br'), pg_temp.p('rafael.gava@bkm.com.br')]);
select pg_temp.como('00000000-0000-0000-0000-000000000005');
do $$ begin
  if exists (select 1 from chat.canais) or exists (select 1 from chat.mensagens) or exists (select 1 from chat.v_mensagens) then
    raise exception 'quem não está no canal leu'; end if;
end $$;
select pg_temp.erro(format($$select chat.enviar(%L, 'oi')$$, (select v from ids where k = 'geral')), '42501');

-- 4. O @ só vale para quem está na conversa (Rafael foi descartado); a Cecília vê 1 não lida com 1 menção.
select pg_temp.como('00000000-0000-0000-0000-000000000004');
do $$ declare r record; begin
  if (select count(*) from chat.mencoes) <> 1 then raise exception 'menção a quem não está no canal'; end if;
  select * into r from chat.minhas_conversas() where nome = 'Geral';
  if r.nao_lidas <> 1 or r.mencoes_nao_lidas <> 1 or r.ultima_texto <> 'Bom dia, @Cecília' or r.papel <> 'membro' then
    raise exception 'barra: %', r; end if;
  perform chat.marcar_lido(r.id, (select max(id) from chat.mensagens));
  if (select nao_lidas from chat.minhas_conversas() where id = r.id) <> 0 then raise exception 'marcar lido'; end if;
end $$;

-- 5. Responder e fio: a resposta em fio soma no fio da raiz e conta como não lida só para quem segue
--    a thread (autor da mãe, quem respondeu, quem foi marcado), com marca de lido própria.
insert into ids select 'raiz', (select max(id) from chat.mensagens);
select chat.enviar((select v::uuid from ids where k = 'geral'), 'Respondendo', '{}', (select v::bigint from ids where k = 'raiz'));
select chat.enviar((select v::uuid from ids where k = 'geral'), 'No fio', '{}', null, (select v::bigint from ids where k = 'raiz'));
select pg_temp.erro(format($$select chat.enviar(%L, 'fio de fio', '{}', null, %s)$$, (select v from ids where k = 'geral'), (select max(id) from chat.mensagens)), '22023');
select pg_temp.como('00000000-0000-0000-0000-000000000001');
do $$ begin
  -- Moises escreveu a mãe: 1 não lida na conversa (Respondendo) + 1 na thread (No fio)
  if (select nao_lidas from chat.minhas_conversas() where nome = 'Geral') <> 2 then raise exception 'fio não contou como não lida'; end if;
  if (select respostas from chat.v_mensagens where id = (select v::bigint from ids where k = 'raiz')) <> 1 then raise exception 'contagem do fio'; end if;
  if (select respostas_nao_lidas from chat.v_mensagens where id = (select v::bigint from ids where k = 'raiz')) <> 1 then raise exception 'não lida na mãe'; end if;
  -- ler a conversa não lê a thread
  perform chat.marcar_lido((select v::uuid from ids where k = 'geral'), (select max(id) from chat.mensagens));
  if (select nao_lidas from chat.minhas_conversas() where nome = 'Geral') <> 1 then raise exception 'ler a conversa leu a thread'; end if;
  perform chat.marcar_fio_lido((select v::bigint from ids where k = 'raiz'), (select max(id) from chat.mensagens));
  if (select nao_lidas from chat.minhas_conversas() where nome = 'Geral') <> 0 then raise exception 'marcar thread lida'; end if;
  if (select respostas_nao_lidas from chat.v_mensagens where id = (select v::bigint from ids where k = 'raiz')) <> 0 then raise exception 'mãe ainda não lida'; end if;
end $$;
-- quem não está na conversa não marca a thread
select pg_temp.como('00000000-0000-0000-0000-000000000005');
select pg_temp.erro(format($$select chat.marcar_fio_lido(%s, 1)$$, (select v from ids where k = 'raiz')), '42501');
select pg_temp.como('00000000-0000-0000-0000-000000000001');

-- 6. Editar e apagar: só o autor; a versão anterior fica guardada e só o autor a lê.
select pg_temp.erro(format($$select chat.editar(%s, 'x')$$, (select max(id) from chat.mensagens)), '42501');
select chat.editar((select v::bigint from ids where k = 'raiz'), 'Bom dia a todos');
select chat.apagar((select v::bigint from ids where k = 'raiz'));
select pg_temp.erro(format($$select chat.editar(%s, 'volta')$$, (select v from ids where k = 'raiz')), '22023');
do $$ begin
  if (select texto from chat.mensagens where id = (select v::bigint from ids where k = 'raiz')) is not null then raise exception 'apagada com texto'; end if;
  if (select string_agg(texto || ':' || motivo, '|' order by id) from chat.versoes) <> 'Bom dia, @Cecília:editou|Bom dia a todos:apagou' then
    raise exception 'versões: %', (select string_agg(texto, '|') from chat.versoes); end if;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000000004');
do $$ begin if exists (select 1 from chat.versoes) then raise exception 'leu versão alheia'; end if; end $$;
select pg_temp.erro($$delete from chat.mensagens$$, '42501');
select pg_temp.erro($$update chat.mensagens set texto = 'x'$$, '42501');

-- 7. Conversa individual: reaproveita a mesma; não recebe convidado; não dá para sair. Grupo: novo,
--    qualquer membro convida.
select pg_temp.como('00000000-0000-0000-0000-000000000001');
insert into ids select 'dm', chat.abrir_conversa(array[pg_temp.p('bruna@bkm.com.br')]);
select pg_temp.como('00000000-0000-0000-0000-000000000006');
do $$ begin
  if chat.abrir_conversa(array[pg_temp.p('moises@bkm.com.br')]) <> (select v::uuid from ids where k = 'dm') then
    raise exception 'duplicou a conversa individual'; end if;
  if (select nome from chat.minhas_conversas() where id = (select v::uuid from ids where k = 'dm')) <> 'Moises Bekerman' then
    raise exception 'nome da individual: %', (select nome from chat.minhas_conversas() where tipo = 'individual'); end if;
end $$;
select pg_temp.erro(format($$select chat.convidar(%L, array[%L]::uuid[])$$, (select v from ids where k = 'dm'), pg_temp.p('rafael.gava@bkm.com.br')), '22023');
select pg_temp.erro(format($$select chat.remover(%L, pessoas.eu())$$, (select v from ids where k = 'dm')), '22023');
insert into ids select 'grupo', chat.abrir_conversa(array[pg_temp.p('moises@bkm.com.br'), pg_temp.p('cecilia.scheydegger@bkm.com.br')]);
select chat.convidar((select v::uuid from ids where k = 'grupo'), array[pg_temp.p('rafael.gava@bkm.com.br')]);
select pg_temp.erro(format($$select chat.criar_subcanal(%L, 'x')$$, (select v from ids where k = 'grupo')), '22023');
do $$ begin
  if (select nome from chat.minhas_conversas() where id = (select v::uuid from ids where k = 'grupo')) <> 'Cecília, Moises, Rafael' then
    raise exception 'nome do grupo: %', (select nome from chat.minhas_conversas() where tipo = 'grupo'); end if;
end $$;
-- Conversa individual: a Cecília não lê.
select pg_temp.como('00000000-0000-0000-0000-000000000004');
do $$ begin if chat.membro((select v::uuid from ids where k = 'dm')) or exists (select 1 from chat.canais where tipo = 'individual') then
  raise exception 'leu conversa individual alheia'; end if; end $$;

-- 8. Arquivar: só admin; arquivado não recebe mensagem (nem nos subcanais) e desarquiva.
select pg_temp.erro(format($$select chat.arquivar(%L)$$, (select v from ids where k = 'geral')), '42501');
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select chat.arquivar((select v::uuid from ids where k = 'geral'));
select pg_temp.erro(format($$select chat.enviar(%L, 'oi')$$, (select v from ids where k = 'sub')), '22023');
select chat.arquivar((select v::uuid from ids where k = 'geral'), false);
select chat.enviar((select v::uuid from ids where k = 'sub'), 'voltou');

-- 9. Sair e administração: o último admin não sai deixando o canal sem admin; passa e sai; sair
--    do canal tira dos subcanais.
select pg_temp.erro(format($$select chat.remover(%L, pessoas.eu())$$, (select v from ids where k = 'geral')), '22023');
select chat.definir_papel((select v::uuid from ids where k = 'geral'), pg_temp.p('cecilia.scheydegger@bkm.com.br'), 'admin');
select chat.remover((select v::uuid from ids where k = 'geral'), pessoas.eu());
do $$ begin if chat.membro((select v::uuid from ids where k = 'sub')) then raise exception 'ficou no subcanal'; end if; end $$;
select pg_temp.como('00000000-0000-0000-0000-000000000004');
do $$ begin
  if (select papel from chat.membros where canal_id = (select v::uuid from ids where k = 'sub') and pessoa_id = pessoas.eu()) <> 'admin' then raise exception 'papel não desceu ao sub'; end if;
end $$;
select pg_temp.erro(format($$select chat.definir_papel(%L, pessoas.eu(), 'membro')$$, (select v from ids where k = 'geral')), '22023');

-- 10. Canal de sistema: só aparece na barra depois de escrever, ser marcado ou seguir; o subcanal é
--     do mesmo sistema; criado à mão, fica sem objeto próprio (8/dez/2026: o objeto de baixo vem pela API).
select pg_temp.admin();
insert into chat.canais (id, tipo, nome, sistema, objeto_tipo, objeto_id)
  values ('00000000-0000-0000-0000-0000000000a1', 'sistema', 'A123 Vila Jacuí', 'terrenos', 'terreno', 'A123');
insert into chat.membros (canal_id, pessoa_id, papel, origem, na_barra)
  select '00000000-0000-0000-0000-0000000000a1', pg_temp.p(e), 'membro', 'sistema', false
    from unnest(array['moises@bkm.com.br', 'cecilia.scheydegger@bkm.com.br', 'bruna@bkm.com.br']) e;
select pg_temp.como('00000000-0000-0000-0000-000000000004');
insert into ids select 'massa', chat.criar_subcanal('00000000-0000-0000-0000-0000000000a1', 'Estudo de massa');
do $$ begin
  if (select sistema is distinct from 'terrenos' or objeto_id is not null from chat.canais where id = (select v::uuid from ids where k = 'massa')) then
    raise exception 'subcanal à mão: sistema do canal, sem objeto';
  end if;
  if (select na_barra from chat.minhas_conversas() where id = '00000000-0000-0000-0000-0000000000a1') then raise exception 'na barra antes'; end if;
end $$;
select chat.enviar((select v::uuid from ids where k = 'massa'), '@Bruna olha o estudo', array[pg_temp.p('bruna@bkm.com.br')]);
do $$ begin
  if not (select na_barra from chat.minhas_conversas() where id = '00000000-0000-0000-0000-0000000000a1') then raise exception 'escreveu e não foi à barra'; end if;
  if not (select na_barra from chat.minhas_conversas() where id = (select v::uuid from ids where k = 'massa')) then raise exception 'sub não segue o canal'; end if;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000000006');
do $$ begin
  if not (select na_barra from chat.minhas_conversas() where id = '00000000-0000-0000-0000-0000000000a1') then raise exception 'marcada e não foi à barra'; end if;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000000001');
do $$ begin
  if (select na_barra from chat.minhas_conversas() where id = '00000000-0000-0000-0000-0000000000a1') then raise exception 'Moises na barra sem participar'; end if;
end $$;
select chat.seguir('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  if not (select na_barra from chat.minhas_conversas() where id = '00000000-0000-0000-0000-0000000000a1') then raise exception 'seguir'; end if;
end $$;
-- canal de sistema não se renomeia pelo chat; dois níveis só
select pg_temp.erro($$select chat.renomear('00000000-0000-0000-0000-0000000000a1', 'x')$$, '42501');

-- 11. Lista para escolher: só habilitados no chat (o Arnon não está); quem não está habilitado não vê.
select pg_temp.como('00000000-0000-0000-0000-000000000004');
do $$ begin
  if (select count(*) from chat.pessoas_do_chat()) <> 4 or exists (select 1 from chat.pessoas_do_chat() where email like 'arnon%') then
    raise exception 'pessoas do chat: %', (select string_agg(email, ',') from chat.pessoas_do_chat()); end if;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000000002');
do $$ begin if exists (select 1 from chat.pessoas_do_chat()) then raise exception 'não habilitado viu a lista'; end if; end $$;

-- 12. Sem login, nada.
select pg_temp.admin();
set role anon;
select pg_temp.erro($$select 1 from chat.mensagens$$, '42501');
select pg_temp.erro($$select chat.minhas_conversas()$$, '42501');
reset role;
