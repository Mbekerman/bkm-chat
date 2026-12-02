-- Página do grupo e do canal, como no WhatsApp (pedido do Moises, 2/dez/2026): foto, descrição,
-- administradores também no grupo, permissões do grupo e o conteúdo da conversa (mídias, links e
-- arquivos) num lugar só.

-- ---------------------------------------------------------------- dados novos
alter table chat.canais
  add column foto            text,                           -- caminho no bucket chat-fotos
  add column so_admin_edita  boolean not null default false, -- grupo: nome, foto e descrição só pelo admin
  add column so_admin_convida boolean not null default false,-- grupo: só o admin adiciona pessoas
  add column so_admin_envia  boolean not null default false; -- grupo e canal: só o admin escreve

-- Grupos que já existiam: quem criou vira admin (ou, se saiu, quem entrou primeiro).
update chat.membros m set papel = 'admin'
  from chat.canais c
 where c.id = m.canal_id and c.tipo = 'grupo' and m.pessoa_id = c.criado_por;
update chat.membros m set papel = 'admin'
 where (m.canal_id, m.pessoa_id) in (
   select distinct on (mm.canal_id) mm.canal_id, mm.pessoa_id
     from chat.membros mm join chat.canais c on c.id = mm.canal_id
    where c.tipo = 'grupo'
      and not exists (select 1 from chat.membros a where a.canal_id = c.id and a.papel = 'admin')
    order by mm.canal_id, mm.entrou_em, mm.pessoa_id);

-- Foto do grupo ou do canal: bucket próprio, privado, só imagem, 5 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-fotos', 'chat-fotos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------- permissões

-- A pessoa logada muda nome, descrição e foto? Canal: admin. Grupo: admin, ou todos se o grupo deixa.
-- Subcanal: admin do canal (nome e descrição; foto não tem). Individual e canal de sistema: não.
create function chat.pode_editar(p_canal uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare c chat.canais; v_eu uuid; v_papel text;
begin
  select * into c from chat.canais where id = p_canal;
  select p.id into v_eu from pessoas.pessoas p where p.usuario_id = auth.uid() and p.ativo;
  if c.id is null or v_eu is null or c.tipo = 'individual' then return false; end if;
  v_papel := chat._papel(coalesce(c.pai_id, c.id), v_eu);
  if v_papel is null then return false; end if;
  if c.tipo = 'grupo' then return v_papel = 'admin' or not c.so_admin_edita; end if;
  return v_papel = 'admin';
end $$;

-- Foto: envia quem pode editar, na pasta da própria conversa; lê quem está na conversa.
create function chat.pode_enviar_foto(p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_canal uuid;
begin
  begin v_canal := split_part(p_nome, '/', 1)::uuid; exception when others then return false; end;
  return p_nome ~ '^[0-9a-f-]{36}/[^/]+$' and chat.pode_editar(v_canal)
     and exists (select 1 from chat.canais where id = v_canal and pai_id is null and tipo in ('canal', 'grupo'));
end $$;

create function chat.pode_ler_foto(p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_canal uuid;
begin
  begin v_canal := split_part(p_nome, '/', 1)::uuid; exception when others then return false; end;
  return chat.membro(v_canal);
end $$;

create policy chat_fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-fotos' and chat.pode_enviar_foto(name));
create policy chat_fotos_ler on storage.objects for select to authenticated
  using (bucket_id = 'chat-fotos' and chat.pode_ler_foto(name));

-- ---------------------------------------------------------------- funções

-- Grupo nasce com quem criou como admin.
create or replace function chat.abrir_conversa(p_pessoas uuid[], p_nome text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); v_outros uuid[]; v_id uuid;
begin
  select coalesce(array_agg(distinct x), '{}') into v_outros from unnest(p_pessoas) x where x <> v_eu;
  if cardinality(v_outros) = 0 then raise exception 'Escolha com quem conversar.' using errcode = '22023'; end if;
  perform chat._habilitadas(v_outros);
  if cardinality(v_outros) = 1 and coalesce(trim(p_nome), '') = '' then
    select c.id into v_id from chat.canais c
     where c.tipo = 'individual'
       and exists (select 1 from chat.membros m where m.canal_id = c.id and m.pessoa_id = v_eu)
       and exists (select 1 from chat.membros m where m.canal_id = c.id and m.pessoa_id = v_outros[1])
     limit 1;
    if v_id is not null then
      update chat.membros set na_barra = true where canal_id = v_id and pessoa_id = v_eu;
      return v_id;
    end if;
    insert into chat.canais (tipo, criado_por) values ('individual', v_eu) returning id into v_id;
    insert into chat.membros (canal_id, pessoa_id, origem)
    select v_id, x, 'conversa' from unnest(array_append(v_outros, v_eu)) x;
    return v_id;
  end if;
  -- grupo (várias pessoas, ou uma só com nome: "Novo grupo")
  insert into chat.canais (tipo, nome, criado_por)
  values ('grupo', nullif(trim(p_nome), ''), v_eu) returning id into v_id;
  insert into chat.membros (canal_id, pessoa_id, papel, origem) values (v_id, v_eu, 'admin', 'criou');
  insert into chat.membros (canal_id, pessoa_id, origem)
  select v_id, x, 'conversa' from unnest(v_outros) x;
  return v_id;
end $$;

-- Convidar: canal, o admin; grupo, qualquer membro, ou só o admin se o grupo pede.
create or replace function chat.convidar(p_canal uuid, p_pessoas uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal); v_papel text; n int;
begin
  v_papel := chat._papel(p_canal, v_eu);
  if v_papel is null then raise exception 'Você não está nesta conversa.' using errcode = '42501'; end if;
  if c.pai_id is not null then raise exception 'Convide para o canal: o subcanal tem os mesmos membros.' using errcode = '22023'; end if;
  if c.tipo = 'individual' then raise exception 'Conversa individual não recebe convidados.' using errcode = '22023'; end if;
  if c.tipo in ('canal', 'sistema') and v_papel <> 'admin' then
    raise exception 'Só o administrador do canal convida.' using errcode = '42501';
  end if;
  if c.tipo = 'grupo' and c.so_admin_convida and v_papel <> 'admin' then
    raise exception 'Só o administrador do grupo adiciona pessoas.' using errcode = '42501';
  end if;
  if c.arquivado_em is not null then raise exception 'Canal arquivado.' using errcode = '22023'; end if;
  perform chat._habilitadas(p_pessoas);
  insert into chat.membros (canal_id, pessoa_id, origem)
  select p_canal, x, 'convite' from unnest(p_pessoas) x on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Tirar: o admin (canal ou grupo). Sair: qualquer um. No canal, o último admin passa a administração
-- antes; no grupo, como no WhatsApp, quem entrou primeiro vira admin sozinho.
create or replace function chat.remover(p_canal uuid, p_pessoa uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal); v_era text;
begin
  if c.pai_id is not null then raise exception 'Saia ou tire do canal: o subcanal tem os mesmos membros.' using errcode = '22023'; end if;
  if c.tipo = 'individual' then raise exception 'Não dá para sair de uma conversa individual.' using errcode = '22023'; end if;
  v_era := chat._papel(p_canal, p_pessoa);
  if v_era is null then return; end if;
  if p_pessoa <> v_eu and chat._papel(p_canal, v_eu) is distinct from 'admin' then
    raise exception 'Só o administrador tira alguém da conversa.' using errcode = '42501';
  end if;
  if c.tipo in ('canal', 'sistema') and v_era = 'admin'
     and not exists (select 1 from chat.membros where canal_id = p_canal and papel = 'admin' and pessoa_id <> p_pessoa)
     and exists (select 1 from chat.membros where canal_id = p_canal and pessoa_id <> p_pessoa) then
    raise exception 'Passe a administração a outra pessoa antes de sair.' using errcode = '22023';
  end if;
  delete from chat.membros where canal_id = p_canal and pessoa_id = p_pessoa;
  if c.tipo = 'grupo' and v_era = 'admin'
     and not exists (select 1 from chat.membros where canal_id = p_canal and papel = 'admin') then
    update chat.membros set papel = 'admin'
     where canal_id = p_canal and pessoa_id = (
       select pessoa_id from chat.membros where canal_id = p_canal order by entrou_em, pessoa_id limit 1);
  end if;
end $$;

-- Tornar ou tirar admin: no canal e no grupo, só o admin.
create or replace function chat.definir_papel(p_canal uuid, p_pessoa uuid, p_papel text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal);
begin
  if c.pai_id is not null or c.tipo = 'individual' then
    raise exception 'Só canal e grupo têm administrador.' using errcode = '22023';
  end if;
  if p_papel not in ('admin', 'membro') then raise exception 'Papel inválido.' using errcode = '22023'; end if;
  if chat._papel(p_canal, v_eu) is distinct from 'admin' then
    raise exception 'Só o administrador muda isso.' using errcode = '42501';
  end if;
  if p_papel = 'membro' and not exists (
       select 1 from chat.membros where canal_id = p_canal and papel = 'admin' and pessoa_id <> p_pessoa) then
    raise exception 'Precisa ficar pelo menos um administrador.' using errcode = '22023';
  end if;
  update chat.membros set papel = p_papel where canal_id = p_canal and pessoa_id = p_pessoa;
  if not found then raise exception 'Essa pessoa não está na conversa.' using errcode = '22023'; end if;
end $$;

-- Nome e descrição: quem pode editar (chat.pode_editar).
create or replace function chat.renomear(p_canal uuid, p_nome text, p_descricao text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal);
begin
  if chat._papel(coalesce(c.pai_id, c.id), v_eu) is null then raise exception 'Você não está nesta conversa.' using errcode = '42501'; end if;
  if c.tipo = 'individual' then raise exception 'Conversa individual não tem nome.' using errcode = '22023'; end if;
  if not chat.pode_editar(p_canal) then
    raise exception 'Só o administrador muda o nome e a descrição.' using errcode = '42501';
  end if;
  if c.tipo = 'sistema' and c.pai_id is null then
    raise exception 'O nome do canal de sistema vem do sistema.' using errcode = '22023';
  end if;
  if c.tipo <> 'grupo' and coalesce(trim(p_nome), '') = '' then raise exception 'O nome não pode ficar em branco.' using errcode = '22023'; end if;
  update chat.canais set nome = nullif(trim(p_nome), ''), descricao = nullif(trim(p_descricao), '') where id = p_canal;
end $$;

-- Foto: o arquivo já enviado ao bucket chat-fotos, na pasta da conversa; nulo tira a foto.
-- A foto antiga fica guardada (nada é apagado).
create function chat.definir_foto(p_canal uuid, p_caminho text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal);
begin
  if c.pai_id is not null or c.tipo not in ('canal', 'grupo') then
    raise exception 'Só canal e grupo têm foto.' using errcode = '22023';
  end if;
  if not chat.pode_editar(p_canal) then raise exception 'Só o administrador muda a foto.' using errcode = '42501'; end if;
  if p_caminho is not null and not exists (
       select 1 from storage.objects o
        where o.bucket_id = 'chat-fotos' and o.name = p_caminho and o.owner_id = auth.uid()::text
          and split_part(o.name, '/', 1) = p_canal::text) then
    raise exception 'Envie a foto antes.' using errcode = '22023';
  end if;
  update chat.canais set foto = p_caminho where id = p_canal;
end $$;

-- Permissões do grupo (e "só admin escreve" também no canal). Só o admin.
create function chat.definir_permissoes(p_canal uuid, p_edita boolean default null, p_convida boolean default null,
                                        p_envia boolean default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal);
begin
  if c.pai_id is not null or c.tipo not in ('canal', 'sistema', 'grupo') then
    raise exception 'Só canal e grupo têm permissões.' using errcode = '22023';
  end if;
  if chat._papel(p_canal, v_eu) is distinct from 'admin' then
    raise exception 'Só o administrador muda as permissões.' using errcode = '42501';
  end if;
  if c.tipo <> 'grupo' and (p_edita is not null or p_convida is not null) then
    raise exception 'No canal só o administrador edita e convida.' using errcode = '22023';
  end if;
  update chat.canais set so_admin_edita = coalesce(p_edita, so_admin_edita),
                         so_admin_convida = coalesce(p_convida, so_admin_convida),
                         so_admin_envia = coalesce(p_envia, so_admin_envia)
   where id = p_canal;
end $$;

-- "Só admin escreve": vale na conversa e nos subcanais, também nas threads.
create function chat.tg_so_admin_envia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c chat.canais;
begin
  select r.* into c from chat.canais x join chat.canais r on r.id = coalesce(x.pai_id, x.id) where x.id = new.canal_id;
  if c.so_admin_envia and chat._papel(c.id, new.autor_id) is distinct from 'admin' then
    raise exception 'Só os administradores escrevem nesta conversa.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger t_so_admin_envia before insert on chat.mensagens for each row execute function chat.tg_so_admin_envia();

-- Conteúdo da conversa (e dos subcanais, quando é o canal de cima): mídias, arquivos ou links, do
-- mais novo ao mais antigo. Só quem está na conversa; nunca de mensagem apagada.
create function chat.conteudo(p_canal uuid, p_tipo text, p_antes bigint default null, p_limite int default 60)
returns table (mensagem_id bigint, canal_id uuid, canal_nome text, autor_nome text, criado_em timestamptz,
               anexo jsonb, link text)
language plpgsql stable security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal); v_lim int := least(greatest(coalesce(p_limite, 60), 1), 200);
begin
  if chat._papel(p_canal, v_eu) is null then raise exception 'Você não está nesta conversa.' using errcode = '42501'; end if;
  if p_tipo not in ('midias', 'arquivos', 'links') then raise exception 'Tipo inválido.' using errcode = '22023'; end if;
  if p_tipo = 'links' then
    return query
    select x.id, x.canal_id, case when s.pai_id is not null then s.nome end, coalesce(p.nome, p.email), x.criado_em,
           null::jsonb, l.link
      from chat.mensagens x
      join chat.canais s on s.id = x.canal_id
      join pessoas.pessoas p on p.id = x.autor_id
      cross join lateral (select distinct (regexp_matches(x.texto, 'https?://[^\s<>"'')]+', 'g'))[1] as link) l
     where (x.canal_id = p_canal or (c.pai_id is null and s.pai_id = p_canal))
       and x.apagado_em is null and x.texto ~* 'https?://'
       and (p_antes is null or x.id < p_antes)
     order by x.id desc, l.link
     limit v_lim;
  else
    return query
    select x.id, x.canal_id, case when s.pai_id is not null then s.nome end, coalesce(p.nome, p.email), x.criado_em,
           jsonb_build_object('id', an.id, 'caminho', an.caminho, 'nome', an.nome, 'tipo', an.tipo,
                              'tamanho', an.tamanho, 'largura', an.largura, 'altura', an.altura), null::text
      from chat.anexos an
      join chat.mensagens x on x.id = an.mensagem_id
      join chat.canais s on s.id = x.canal_id
      join pessoas.pessoas p on p.id = x.autor_id
     where (x.canal_id = p_canal or (c.pai_id is null and s.pai_id = p_canal))
       and x.apagado_em is null
       and (p_antes is null or x.id < p_antes)
       and ((p_tipo = 'midias') = (an.tipo in ('image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp')))
     order by x.id desc, an.id
     limit v_lim;
  end if;
end $$;

-- Quantos de cada, para as abas da página.
create function chat.conteudo_contagem(p_canal uuid)
returns table (midias int, arquivos int, links int, favoritas int)
language plpgsql stable security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal);
begin
  if chat._papel(p_canal, v_eu) is null then raise exception 'Você não está nesta conversa.' using errcode = '42501'; end if;
  return query
  with msgs as (
    select x.* from chat.mensagens x join chat.canais s on s.id = x.canal_id
     where (x.canal_id = p_canal or (c.pai_id is null and s.pai_id = p_canal)) and x.apagado_em is null)
  select (select count(*)::int from chat.anexos an join msgs on msgs.id = an.mensagem_id
           where an.tipo in ('image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp')),
         (select count(*)::int from chat.anexos an join msgs on msgs.id = an.mensagem_id
           where an.tipo not in ('image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp')),
         (select count(*)::int from msgs, lateral (select distinct (regexp_matches(msgs.texto, 'https?://[^\s<>"'')]+', 'g'))[1]) l
           where msgs.texto ~* 'https?://'),
         (select count(*)::int from msgs join chat.favoritas f on f.mensagem_id = msgs.id and f.pessoa_id = v_eu);
end $$;

-- A barra lateral ganha a foto, as permissões, quem criou e quando.
drop function chat.minhas_conversas();
create function chat.minhas_conversas()
returns table (
  id uuid, tipo text, pai_id uuid, nome text, descricao text, sistema text, objeto_tipo text, objeto_id text,
  arquivado boolean, papel text, na_barra boolean, avisos text, nao_lidas int, mencoes_nao_lidas int,
  ultima_em timestamptz, ultima_texto text, ultima_autor text, outro_id uuid, outro_foto text,
  foto text, so_admin_edita boolean, so_admin_convida boolean, so_admin_envia boolean,
  pode_editar boolean, criado_por uuid, criado_em timestamptz
) language sql stable security definer set search_path = '' as $$
  with eu as (select p.id from pessoas.pessoas p where p.usuario_id = auth.uid() and p.ativo)
  select c.id, c.tipo, c.pai_id,
         coalesce(c.nome, case when c.tipo = 'individual' then coalesce(o.nome, o.email) else
           (select string_agg(coalesce(split_part(p.nome, ' ', 1), p.email), ', ' order by p.nome)
              from chat.membros mm join pessoas.pessoas p on p.id = mm.pessoa_id
             where mm.canal_id = c.id and mm.pessoa_id <> (select id from eu)) end),
         c.descricao, c.sistema, c.objeto_tipo, c.objeto_id,
         c.arquivado_em is not null, m.papel,
         coalesce((select mp.na_barra from chat.membros mp where mp.canal_id = c.pai_id and mp.pessoa_id = m.pessoa_id), m.na_barra),
         m.avisos,
         (select count(*)::int from chat.mensagens x
           where x.canal_id = c.id and x.fio_id is null and x.id > m.lido_ate and x.autor_id <> m.pessoa_id and x.apagado_em is null)
         + (select count(*)::int from chat.mensagens x
              join chat.mensagens r on r.id = x.fio_id
              left join chat.fios_lidos f on f.fio_id = r.id and f.pessoa_id = m.pessoa_id
             where r.canal_id = c.id and x.autor_id <> m.pessoa_id and x.apagado_em is null
               and x.id > coalesce(f.lido_ate, 0) and chat._segue_fio(r.id, m.pessoa_id)),
         (select count(*)::int from chat.mencoes mc join chat.mensagens x on x.id = mc.mensagem_id
           where x.canal_id = c.id and mc.pessoa_id = m.pessoa_id and x.apagado_em is null
             and x.id > case when x.fio_id is null then m.lido_ate else coalesce(
               (select fl.lido_ate from chat.fios_lidos fl where fl.fio_id = x.fio_id and fl.pessoa_id = m.pessoa_id), 0) end),
         c.ultima_em, u.texto, u.autor, o.id, o.foto_url,
         coalesce(c.foto, cp.foto), coalesce(cp.so_admin_edita, c.so_admin_edita), coalesce(cp.so_admin_convida, c.so_admin_convida),
         coalesce(cp.so_admin_envia, c.so_admin_envia), chat.pode_editar(c.id), c.criado_por, c.criado_em
    from chat.membros m
    join chat.canais c on c.id = m.canal_id
    left join chat.canais cp on cp.id = c.pai_id
    left join lateral (
      select p.id, p.nome, p.email, p.foto_url from chat.membros mo join pessoas.pessoas p on p.id = mo.pessoa_id
       where c.tipo = 'individual' and mo.canal_id = c.id and mo.pessoa_id <> m.pessoa_id limit 1) o on true
    left join lateral (
      select case when x.apagado_em is not null then 'Mensagem apagada'
                  when x.texto is not null then x.texto
                  when (select count(*) from chat.anexos an where an.mensagem_id = x.id) > 1 then 'Anexos'
                  when exists (select 1 from chat.anexos an where an.mensagem_id = x.id and an.tipo like 'image/%') then 'Foto'
                  else coalesce((select an.nome from chat.anexos an where an.mensagem_id = x.id limit 1), '') end as texto,
             coalesce(split_part(p.nome, ' ', 1), p.email) as autor
        from chat.mensagens x join pessoas.pessoas p on p.id = x.autor_id
       where x.canal_id = c.id and x.fio_id is null order by x.id desc limit 1) u on true
   where m.pessoa_id = (select id from eu)
     and exists (select 1 from pessoas.habilitacoes h where h.pessoa_id = m.pessoa_id and h.sistema = 'chat')
   order by c.ultima_em desc
$$;

revoke all on function chat.pode_editar(uuid), chat.pode_enviar_foto(text), chat.pode_ler_foto(text),
  chat.definir_foto(uuid, text), chat.definir_permissoes(uuid, boolean, boolean, boolean), chat.tg_so_admin_envia(),
  chat.conteudo(uuid, text, bigint, int), chat.conteudo_contagem(uuid),
  chat.minhas_conversas(), chat.abrir_conversa(uuid[], text), chat.convidar(uuid, uuid[]), chat.remover(uuid, uuid),
  chat.definir_papel(uuid, uuid, text), chat.renomear(uuid, text, text)
  from public, anon, authenticated;
grant execute on function chat.pode_editar(uuid), chat.pode_enviar_foto(text), chat.pode_ler_foto(text),
  chat.definir_foto(uuid, text), chat.definir_permissoes(uuid, boolean, boolean, boolean),
  chat.conteudo(uuid, text, bigint, int), chat.conteudo_contagem(uuid),
  chat.minhas_conversas(), chat.abrir_conversa(uuid[], text), chat.convidar(uuid, uuid[]), chat.remover(uuid, uuid),
  chat.definir_papel(uuid, uuid, text), chat.renomear(uuid, text, text)
  to authenticated;
