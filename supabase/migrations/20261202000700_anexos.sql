-- Anexos nas mensagens (pedido do Moises, 2/dez/2026): fotos, PDFs, planilhas, DWG e outros, até
-- 25 MB cada e 10 por mensagem, no Storage do Supabase (bucket privado chat-anexos), na pasta da
-- conversa: {canal_id}/{uuid}_{arquivo}. Só quem está na conversa envia e abre. Nada se apaga:
-- a mensagem apagada esconde os anexos (o arquivo fica, só para quem o enviou).

insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-anexos', 'chat-anexos', false, 26214400)
on conflict (id) do nothing;

create table chat.anexos (
  id          bigint generated always as identity primary key,
  mensagem_id bigint not null references chat.mensagens(id),
  caminho     text not null unique,
  nome        text not null,
  tipo        text not null,
  tamanho     bigint,
  largura     int,
  altura      int,
  criado_em   timestamptz not null default clock_timestamp()
);
-- mensagem só com anexo não tem texto: a versão guardada ao editar ou apagar pode ser vazia
alter table chat.versoes alter column texto drop not null;

create index anexos_mensagem on chat.anexos (mensagem_id);
alter table chat.anexos enable row level security;
create policy ler on chat.anexos for select to authenticated
  using (exists (select 1 from chat.mensagens x where x.id = mensagem_id and x.apagado_em is null and chat.membro(x.canal_id)));
revoke all on chat.anexos from public, anon, authenticated;
grant select on chat.anexos to authenticated;

-- A pessoa logada pode subir arquivo nesta pasta? (membro da conversa, canal não arquivado)
create function chat.pode_enviar_anexo(p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_canal uuid;
begin
  begin v_canal := split_part(p_nome, '/', 1)::uuid; exception when others then return false; end;
  return chat.membro(v_canal) and p_nome ~ '^[0-9a-f-]{36}/[^/]+$'
     and not exists (select 1 from chat.canais c left join chat.canais cp on cp.id = c.pai_id
                      where c.id = v_canal and (c.arquivado_em is not null or cp.arquivado_em is not null));
end $$;

-- A pessoa logada pode abrir o arquivo? Quem está na conversa, se a mensagem não foi apagada; e quem
-- enviou (antes de mandar a mensagem, ou depois de apagada).
create function chat.pode_ler_anexo(p_nome text, p_dono text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_dono = auth.uid()::text
      or exists (select 1 from chat.anexos a join chat.mensagens x on x.id = a.mensagem_id
                  where a.caminho = p_nome and x.apagado_em is null and chat.membro(x.canal_id))
$$;

create policy chat_anexos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-anexos' and chat.pode_enviar_anexo(name));
create policy chat_anexos_ler on storage.objects for select to authenticated
  using (bucket_id = 'chat-anexos' and chat.pode_ler_anexo(name, owner_id));

-- Enviar com anexos (o texto passa a ser opcional quando há anexo).
drop function chat.enviar(uuid, text, uuid[], bigint, bigint);
create function chat.enviar(p_canal uuid, p_texto text, p_mencoes uuid[] default '{}',
                            p_resposta_a bigint default null, p_fio bigint default null, p_anexos jsonb default '[]')
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal); v_id bigint; a jsonb; o record; n int := 0;
begin
  if chat._papel(p_canal, v_eu) is null then raise exception 'Você não está nesta conversa.' using errcode = '42501'; end if;
  if c.arquivado_em is not null then raise exception 'Canal arquivado: não recebe mensagens.' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p_anexos, '[]')) <> 'array' then raise exception 'Anexos inválidos.' using errcode = '22023'; end if;
  n := jsonb_array_length(coalesce(p_anexos, '[]'));
  if n > 10 then raise exception 'No máximo 10 anexos por mensagem.' using errcode = '22023'; end if;
  if coalesce(trim(p_texto), '') = '' and n = 0 then raise exception 'Mensagem vazia.' using errcode = '22023'; end if;
  if p_resposta_a is not null and not exists (select 1 from chat.mensagens where id = p_resposta_a and canal_id = p_canal) then
    raise exception 'A mensagem respondida não é desta conversa.' using errcode = '22023';
  end if;
  if p_fio is not null and not exists (select 1 from chat.mensagens where id = p_fio and canal_id = p_canal and fio_id is null) then
    raise exception 'O fio não é desta conversa.' using errcode = '22023';
  end if;
  insert into chat.mensagens (canal_id, autor_id, texto, resposta_a, fio_id)
  values (p_canal, v_eu, nullif(trim(p_texto), ''), p_resposta_a, p_fio) returning id into v_id;
  -- cada anexo: arquivo já enviado por quem escreve, na pasta desta conversa, ainda sem mensagem
  for a in select * from jsonb_array_elements(coalesce(p_anexos, '[]')) loop
    select ob.name, ob.metadata into o from storage.objects ob
     where ob.bucket_id = 'chat-anexos' and ob.name = a->>'caminho' and ob.owner_id = auth.uid()::text;
    if o.name is null or split_part(o.name, '/', 1) <> p_canal::text then
      raise exception 'Anexo não encontrado nesta conversa.' using errcode = '22023';
    end if;
    if exists (select 1 from chat.anexos x where x.caminho = o.name) then
      raise exception 'Anexo já usado em outra mensagem.' using errcode = '22023';
    end if;
    insert into chat.anexos (mensagem_id, caminho, nome, tipo, tamanho, largura, altura)
    values (v_id, o.name, left(coalesce(nullif(trim(a->>'nome'), ''), split_part(o.name, '/', 2)), 255),
            coalesce(o.metadata->>'mimetype', a->>'tipo', 'application/octet-stream'),
            coalesce((o.metadata->>'size')::bigint, (a->>'tamanho')::bigint),
            (a->>'largura')::int, (a->>'altura')::int);
  end loop;
  perform chat._mencionar(v_id, p_canal, v_eu, p_mencoes);
  update chat.canais set ultima_em = now() where id in (p_canal, c.pai_id);
  -- quem escreve passa a ver o canal na barra e leu até aqui
  update chat.membros set na_barra = true where canal_id = coalesce(c.pai_id, c.id) and pessoa_id = v_eu;
  update chat.membros set lido_ate = greatest(lido_ate, v_id) where canal_id = p_canal and pessoa_id = v_eu;
  return v_id;
end $$;

create or replace function chat.minhas_conversas()
returns table (
  id uuid, tipo text, pai_id uuid, nome text, descricao text, sistema text, objeto_tipo text, objeto_id text,
  arquivado boolean, papel text, na_barra boolean, avisos text, nao_lidas int, mencoes_nao_lidas int,
  ultima_em timestamptz, ultima_texto text, ultima_autor text, outro_id uuid, outro_foto text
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
         c.ultima_em, u.texto, u.autor, o.id, o.foto_url
    from chat.membros m
    join chat.canais c on c.id = m.canal_id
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

create or replace view chat.v_mensagens with (security_invoker = true) as
  select x.id, x.canal_id, x.autor_id, p.nome as autor_nome, p.email as autor_email, p.foto_url as autor_foto,
         x.texto, x.resposta_a, x.fio_id, x.criado_em, x.editado_em, x.apagado_em,
         (select count(*)::int from chat.mensagens f where f.fio_id = x.id) as respostas,
         (select max(f.criado_em) from chat.mensagens f where f.fio_id = x.id) as ultima_resposta_em,
         coalesce((select array_agg(mc.pessoa_id) from chat.mencoes mc where mc.mensagem_id = x.id), '{}') as mencoes,
         case when x.fio_id is null and exists (select 1 from chat.mensagens f where f.fio_id = x.id)
              then chat.fio_nao_lidas(x.id) else 0 end as respostas_nao_lidas,
         exists (select 1 from chat.favoritas fv join pessoas.pessoas pe on pe.id = fv.pessoa_id
                  where fv.mensagem_id = x.id and pe.usuario_id = auth.uid()) as favorita,
         case when x.apagado_em is null then coalesce((
           select jsonb_agg(jsonb_build_object('id', an.id, 'caminho', an.caminho, 'nome', an.nome, 'tipo', an.tipo,
                                               'tamanho', an.tamanho, 'largura', an.largura, 'altura', an.altura) order by an.id)
             from chat.anexos an where an.mensagem_id = x.id), '[]') else '[]' end as anexos
    from chat.mensagens x join pessoas.pessoas p on p.id = x.autor_id;

revoke all on function chat.enviar(uuid, text, uuid[], bigint, bigint, jsonb), chat.pode_enviar_anexo(text),
  chat.pode_ler_anexo(text, text) from public, anon, authenticated;
grant execute on function chat.enviar(uuid, text, uuid[], bigint, bigint, jsonb), chat.pode_enviar_anexo(text),
  chat.pode_ler_anexo(text, text) to authenticated;
