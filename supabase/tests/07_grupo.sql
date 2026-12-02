-- Página do grupo e do canal: admin no grupo, permissões, foto, conteúdo. u1 Moises, u4 Cecília,
-- u5 Rafael (habilitados); u6 Bruna fica de fora (suspensa no 03).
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
insert into x select 'moises', id from pessoas.pessoas where email = 'moises@bkm.com.br';
insert into x select 'cecilia', id from pessoas.pessoas where email = 'cecilia.scheydegger@bkm.com.br';
insert into x select 'rafael', id from pessoas.pessoas where email = 'rafael.gava@bkm.com.br';
insert into x select 'bruna', id from pessoas.pessoas where email = 'bruna@bkm.com.br';
create function pg_temp.v(k text) returns uuid language sql as $$ select v::uuid from x where x.k = $1 $$;
grant execute on function pg_temp.v(text) to authenticated;

-- 1. Novo grupo com uma pessoa só (com nome) é grupo, não conversa individual; quem cria é admin.
select pg_temp.como('00000000-0000-0000-0000-000000000001');
insert into x select 'g1', chat.abrir_conversa(array[pg_temp.v('cecilia')], 'Obra A123');
insert into x select 'g', chat.abrir_conversa(array[pg_temp.v('cecilia')], 'Visita');
do $$ begin
  if (select tipo from chat.canais where id = pg_temp.v('g1')) <> 'grupo' then raise exception 'grupo de uma pessoa'; end if;
  if (select papel from chat.minhas_conversas() where id = pg_temp.v('g')) <> 'admin' then raise exception 'criador admin'; end if;
  if not (select pode_editar from chat.minhas_conversas() where id = pg_temp.v('g')) then raise exception 'pode_editar'; end if;
  if (select count(*) from chat.membros where canal_id = pg_temp.v('g')) <> 2 then raise exception 'membros'; end if;
end $$;

-- 2. Membro comum: edita e convida por padrão; não tira ninguém nem dá admin nem muda permissões.
select pg_temp.como('00000000-0000-0000-0000-000000000004');
select chat.renomear(pg_temp.v('g'), 'Visita ao terreno', 'Sábado 9h');
select chat.convidar(pg_temp.v('g'), array[pg_temp.v('rafael')]);
select pg_temp.erro($$select chat.remover(pg_temp.v('g'), pg_temp.v('rafael'))$$, '42501');
select pg_temp.erro($$select chat.definir_papel(pg_temp.v('g'), pg_temp.v('cecilia'), 'admin')$$, '42501');
select pg_temp.erro($$select chat.definir_permissoes(pg_temp.v('g'), true)$$, '42501');

-- 3. Admin fecha a edição e o convite: o membro comum para de editar, convidar e pôr foto.
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select chat.definir_permissoes(pg_temp.v('g'), true, true);
select pg_temp.como('00000000-0000-0000-0000-000000000004');
select pg_temp.erro($$select chat.renomear(pg_temp.v('g'), 'x')$$, '42501');
select pg_temp.erro($$select chat.convidar(pg_temp.v('g'), array[pg_temp.v('moises')])$$, '42501');
select pg_temp.erro(format($$insert into storage.objects (bucket_id, name) values ('chat-fotos', %L)$$, pg_temp.v('g') || '/c.jpg'), '42501');
do $$ begin if (select pode_editar from chat.minhas_conversas() where id = pg_temp.v('g')) then raise exception 'pode_editar fechado'; end if; end $$;

-- 4. Foto: o admin envia na pasta do grupo e define; todos do grupo leem; quem está fora, não.
select pg_temp.como('00000000-0000-0000-0000-000000000001');
insert into storage.objects (bucket_id, name) values ('chat-fotos', pg_temp.v('g') || '/f1.jpg');
select pg_temp.erro($$select chat.definir_foto(pg_temp.v('g'), pg_temp.v('g') || '/nao-existe.jpg')$$, '22023');
select pg_temp.erro($$select chat.definir_foto(pg_temp.v('g1'), pg_temp.v('g') || '/f1.jpg')$$, '22023');
select chat.definir_foto(pg_temp.v('g'), pg_temp.v('g') || '/f1.jpg');
select pg_temp.como('00000000-0000-0000-0000-000000000004');
do $$ begin
  if (select foto from chat.minhas_conversas() where id = pg_temp.v('g')) is null then raise exception 'foto na barra'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'chat-fotos') then raise exception 'membro lê foto'; end if;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000000001');
insert into x select 'c', chat.criar_canal('Sem Cecília');
select pg_temp.como('00000000-0000-0000-0000-000000000004');
select pg_temp.erro(format($$insert into storage.objects (bucket_id, name) values ('chat-fotos', %L)$$, pg_temp.v('c') || '/c.jpg'), '42501');
-- conversa individual não tem foto
select pg_temp.como('00000000-0000-0000-0000-000000000001');
insert into x select 'ind', chat.abrir_conversa(array[pg_temp.v('rafael')]);
select pg_temp.erro($$select chat.definir_foto(pg_temp.v('ind'), null)$$, '22023');

-- 5. Admin dá admin a Cecília, ela tira alguém (e o põe de volta); o último admin não deixa de ser admin.
select chat.definir_papel(pg_temp.v('g'), pg_temp.v('cecilia'), 'admin');
select pg_temp.como('00000000-0000-0000-0000-000000000004');
select chat.remover(pg_temp.v('g'), pg_temp.v('rafael'));
do $$ begin if (select count(*) from chat.membros where canal_id = pg_temp.v('g')) <> 2 then raise exception 'tirou'; end if; end $$;
select chat.convidar(pg_temp.v('g'), array[pg_temp.v('rafael')]);
select chat.definir_papel(pg_temp.v('g'), pg_temp.v('moises'), 'membro');
select pg_temp.erro($$select chat.definir_papel(pg_temp.v('g'), pg_temp.v('cecilia'), 'membro')$$, '22023');

-- 6. Último admin sai do grupo: quem entrou primeiro vira admin sozinho.
select chat.remover(pg_temp.v('g'), pg_temp.v('cecilia'));
select pg_temp.como('00000000-0000-0000-0000-000000000001');
do $$ begin
  if (select papel from chat.minhas_conversas() where id = pg_temp.v('g')) <> 'admin' then raise exception 'admin automático'; end if;
end $$;

-- 7. Só admin escreve: Rafael (membro) é recusado, também na thread; o admin escreve.
select chat.definir_permissoes(pg_temp.v('g'), p_envia => true);
insert into x select 'm1', chat.enviar(pg_temp.v('g'), 'Aviso: veja https://exemplo.com/a e https://exemplo.com/b');
select pg_temp.como('00000000-0000-0000-0000-000000000005');
select pg_temp.erro($$select chat.enviar(pg_temp.v('g'), 'oi')$$, '42501');
select pg_temp.erro($$select chat.enviar(pg_temp.v('g'), 'oi', '{}', null, (select v::bigint from x where k = 'm1'))$$, '42501');
select pg_temp.como('00000000-0000-0000-0000-000000000001');
select chat.definir_permissoes(pg_temp.v('g'), p_envia => false);
-- canal: edita e convida não se mudam
select pg_temp.erro($$select chat.definir_permissoes(pg_temp.v('c'), true)$$, '22023');

-- 8. Conteúdo: links e anexos, com contagem; quem está fora não vê.
insert into storage.objects (bucket_id, name, metadata) values
  ('chat-anexos', pg_temp.v('g') || '/u1_foto.jpg', '{"mimetype":"image/jpeg","size":10}'),
  ('chat-anexos', pg_temp.v('g') || '/u2_planta.pdf', '{"mimetype":"application/pdf","size":20}');
select chat.enviar(pg_temp.v('g'), null, '{}', null, null,
  jsonb_build_array(jsonb_build_object('caminho', pg_temp.v('g') || '/u1_foto.jpg', 'nome', 'foto.jpg'),
                    jsonb_build_object('caminho', pg_temp.v('g') || '/u2_planta.pdf', 'nome', 'planta.pdf')));
do $$ declare r record; begin
  select * into r from chat.conteudo_contagem(pg_temp.v('g'));
  if r.midias <> 1 or r.arquivos <> 1 or r.links <> 2 then raise exception 'contagem %', r; end if;
  if (select count(*) from chat.conteudo(pg_temp.v('g'), 'links')) <> 2 then raise exception 'links'; end if;
  if (select anexo->>'nome' from chat.conteudo(pg_temp.v('g'), 'arquivos')) <> 'planta.pdf' then raise exception 'arquivos'; end if;
  if (select anexo->>'nome' from chat.conteudo(pg_temp.v('g'), 'midias')) <> 'foto.jpg' then raise exception 'midias'; end if;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000000006');
select pg_temp.erro($$select * from chat.conteudo(pg_temp.v('g'), 'links')$$, '42501');
select pg_temp.erro($$select * from chat.conteudo_contagem(pg_temp.v('g'))$$, '42501');

reset role;
