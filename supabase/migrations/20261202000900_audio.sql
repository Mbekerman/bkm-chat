-- Mensagem de áudio (pedido do Moises, 2/dez/2026): o áudio é um anexo como outro qualquer (bucket
-- chat-anexos, tipo audio/*). Só muda a prévia da barra lateral, que passa a dizer "Áudio" no lugar
-- do nome do arquivo.
create or replace function chat.minhas_conversas()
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
                  when exists (select 1 from chat.anexos an where an.mensagem_id = x.id and an.tipo like 'audio/%') then 'Áudio'
                  else coalesce((select an.nome from chat.anexos an where an.mensagem_id = x.id limit 1), '') end as texto,
             coalesce(split_part(p.nome, ' ', 1), p.email) as autor
        from chat.mensagens x join pessoas.pessoas p on p.id = x.autor_id
       where x.canal_id = c.id and x.fio_id is null order by x.id desc limit 1) u on true
   where m.pessoa_id = (select id from eu)
     and exists (select 1 from pessoas.habilitacoes h where h.pessoa_id = m.pessoa_id and h.sistema = 'chat')
   order by c.ultima_em desc
$$;

revoke all on function chat.minhas_conversas() from public, anon, authenticated;
grant execute on function chat.minhas_conversas() to authenticated;
