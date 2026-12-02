-- Não lidas nas threads (pedido do Moises, 2/dez/2026): cada pessoa tem a marca de lido de cada
-- thread que segue. Segue a thread quem escreveu a mensagem mãe, quem respondeu nela e quem foi
-- marcado nela, como no Slack. As respostas não lidas entram na contagem da barra lateral e
-- aparecem na mensagem mãe.

create table chat.fios_lidos (
  fio_id    bigint not null references chat.mensagens(id),
  pessoa_id uuid not null references pessoas.pessoas(id),
  lido_ate  bigint not null default 0,
  primary key (fio_id, pessoa_id)
);
alter table chat.fios_lidos enable row level security;
revoke all on chat.fios_lidos from public, anon, authenticated;

-- A pessoa segue a thread?
create function chat._segue_fio(p_fio bigint, p_pessoa uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from chat.mensagens r where r.id = p_fio and r.autor_id = p_pessoa)
      or exists (select 1 from chat.mensagens x where x.fio_id = p_fio and x.autor_id = p_pessoa)
      or exists (select 1 from chat.mencoes mc join chat.mensagens x on x.id = mc.mensagem_id
                  where (x.id = p_fio or x.fio_id = p_fio) and mc.pessoa_id = p_pessoa)
$$;

-- Respostas não lidas da thread para quem está logado (0 se não segue ou não está na conversa).
create function chat.fio_nao_lidas(p_fio bigint) returns int
language sql stable security definer set search_path = '' as $$
  with eu as (select p.id from pessoas.pessoas p where p.usuario_id = auth.uid() and p.ativo)
  select coalesce((
    select count(*)::int from chat.mensagens x
      join chat.mensagens r on r.id = x.fio_id
      left join chat.fios_lidos f on f.fio_id = r.id and f.pessoa_id = (select id from eu)
     where r.id = p_fio and x.autor_id <> (select id from eu) and x.apagado_em is null
       and x.id > coalesce(f.lido_ate, 0)
       and chat.membro(r.canal_id) and chat._segue_fio(r.id, (select id from eu))), 0)
$$;

-- Marca a thread como lida até a resposta p_ate.
create function chat.marcar_fio_lido(p_fio bigint, p_ate bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); r chat.mensagens;
begin
  select * into r from chat.mensagens where id = p_fio and fio_id is null;
  if r.id is null or not chat.membro(r.canal_id) then
    raise exception 'Thread não encontrada.' using errcode = '42501';
  end if;
  insert into chat.fios_lidos (fio_id, pessoa_id, lido_ate) values (p_fio, v_eu, p_ate)
  on conflict (fio_id, pessoa_id) do update set lido_ate = greatest(chat.fios_lidos.lido_ate, excluded.lido_ate);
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
      select case when x.apagado_em is null then x.texto else 'Mensagem apagada' end as texto,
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
              then chat.fio_nao_lidas(x.id) else 0 end as respostas_nao_lidas
    from chat.mensagens x join pessoas.pessoas p on p.id = x.autor_id;

revoke all on function chat._segue_fio(bigint, uuid), chat.fio_nao_lidas(bigint), chat.marcar_fio_lido(bigint, bigint)
  from public, anon, authenticated;
grant execute on function chat.fio_nao_lidas(bigint), chat.marcar_fio_lido(bigint, bigint) to authenticated;
