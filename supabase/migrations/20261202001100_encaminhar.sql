-- Encaminhar mensagens (pedido do Moises, 2/dez/2026): uma ou mais mensagens para uma ou mais
-- conversas (pessoa, grupo ou canal). A cópia leva texto, anexos e localização, sem marcações,
-- resposta nem fio. Quem encaminha é o autor da cópia; a mensagem guarda quem a escreveu primeiro
-- (autor_original_id), e a vista mostra "Encaminhada" quando esse primeiro autor não é o autor
-- da cópia (encaminhar a própria mensagem, mesmo depois de várias voltas, não leva o aviso).

alter table chat.mensagens
  add column encaminhada_de bigint references chat.mensagens(id),
  add column autor_original_id uuid references pessoas.pessoas(id);

-- o mesmo arquivo passa a servir a várias mensagens (a cópia aponta para o arquivo da original;
-- chat.pode_ler_anexo já libera quem está em qualquer conversa onde ele aparece)
alter table chat.anexos drop constraint anexos_caminho_key;
create index anexos_caminho on chat.anexos (caminho);

-- encaminhada de outra pessoa não se edita: o texto é de quem escreveu primeiro
create function chat.tg_encaminhada_sem_edicao() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.autor_original_id is not null and old.autor_original_id <> old.autor_id
     and new.apagado_em is null and new.texto is distinct from old.texto then
    raise exception 'Mensagem encaminhada não se edita.' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger t_encaminhada_sem_edicao before update on chat.mensagens
  for each row execute function chat.tg_encaminhada_sem_edicao();

create function chat.encaminhar(p_mensagens bigint[], p_canais uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); v_canais uuid[]; v_msgs bigint[]; d uuid; c chat.canais; m chat.mensagens;
        v_id bigint; n int := 0;
begin
  select coalesce(array_agg(distinct x), '{}') into v_canais from unnest(p_canais) x where x is not null;
  select coalesce(array_agg(distinct x order by x), '{}') into v_msgs from unnest(p_mensagens) x where x is not null;
  if cardinality(v_msgs) = 0 then raise exception 'Escolha as mensagens.' using errcode = '22023'; end if;
  if cardinality(v_canais) = 0 then raise exception 'Escolha para quem encaminhar.' using errcode = '22023'; end if;
  if cardinality(v_msgs) > 50 then raise exception 'No máximo 50 mensagens de uma vez.' using errcode = '22023'; end if;
  if cardinality(v_canais) > 20 then raise exception 'No máximo 20 conversas de uma vez.' using errcode = '22023'; end if;
  -- origem: só o que a pessoa pode ler, e não apagado
  foreach v_id in array v_msgs loop
    select * into m from chat.mensagens where id = v_id;
    if m.id is null or chat._papel(m.canal_id, v_eu) is null then
      raise exception 'Mensagem não encontrada.' using errcode = 'P0002';
    end if;
    if m.apagado_em is not null then raise exception 'Mensagem apagada não se encaminha.' using errcode = '22023'; end if;
  end loop;
  foreach d in array v_canais loop
    c := chat._canal(d);
    if c.id is null or chat._papel(d, v_eu) is null then raise exception 'Você não está nesta conversa.' using errcode = '42501'; end if;
    if c.arquivado_em is not null or exists (select 1 from chat.canais p where p.id = c.pai_id and p.arquivado_em is not null) then
      raise exception 'Canal arquivado: não recebe mensagens.' using errcode = '22023';
    end if;
    -- na ordem em que foram escritas
    for m in select * from chat.mensagens where id = any(v_msgs) order by id loop
      insert into chat.mensagens (canal_id, autor_id, texto, local, encaminhada_de, autor_original_id)
      values (d, v_eu, m.texto, m.local, m.id, coalesce(m.autor_original_id, m.autor_id)) returning id into v_id;
      insert into chat.anexos (mensagem_id, caminho, nome, tipo, tamanho, largura, altura)
      select v_id, a.caminho, a.nome, a.tipo, a.tamanho, a.largura, a.altura
        from chat.anexos a where a.mensagem_id = m.id order by a.id;
      n := n + 1;
    end loop;
    update chat.canais set ultima_em = now() where id in (d, c.pai_id);
    update chat.membros set na_barra = true where canal_id = coalesce(c.pai_id, c.id) and pessoa_id = v_eu;
    update chat.membros set lido_ate = greatest(lido_ate, v_id) where canal_id = d and pessoa_id = v_eu;
  end loop;
  return n;
end $$;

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
             from chat.anexos an where an.mensagem_id = x.id), '[]') else '[]' end as anexos,
         case when x.apagado_em is null then x.local end as local,
         coalesce(x.autor_original_id <> x.autor_id, false) as encaminhada
    from chat.mensagens x join pessoas.pessoas p on p.id = x.autor_id;

revoke all on function chat.encaminhar(bigint[], uuid[]), chat.tg_encaminhada_sem_edicao() from public, anon, authenticated;
grant execute on function chat.encaminhar(bigint[], uuid[]) to authenticated;
