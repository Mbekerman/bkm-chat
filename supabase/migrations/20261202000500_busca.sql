-- Busca de mensagens (pedido do Moises, 2/dez/2026): sem acento e sem diferença de maiúsculas,
-- acha palavra pela metade ("viab" acha "viabilidade"), só nas conversas em que a pessoa está,
-- nunca em mensagem apagada e, na editada, só no texto atual. Serve à busca geral da barra, à
-- lupa da conversa e da thread e à gaveta com filtros.

create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- Texto sem acento e em minúsculas (imutável para servir ao índice).
create function chat.normalizar(t text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, '')))
$$;

create index mensagens_busca on chat.mensagens using gin (chat.normalizar(texto) extensions.gin_trgm_ops)
  where texto is not null;

-- Busca. Cada palavra digitada (2 letras ou mais) precisa aparecer no texto, em qualquer ordem.
-- Filtros (todos opcionais), em p_filtros:
--   Onde (vários juntos; vale o que estiver em qualquer um deles):
--     canais (uuid[]): conversas, canais ou subcanais escolhidos; subcanais (bool): com os subcanais
--       dos canais escolhidos
--     onde (text[]): 'canais' (todos os canais e canais de sistema) e/ou 'conversas' (todas as
--       individuais e grupos)
--   fio (bigint): só a thread (a mensagem mãe e as respostas)
--   de (uuid[]): quem escreveu; com (uuid[]): conversas em que todas essas pessoas estão
--   menciona (uuid[]): mensagens que marcam alguma dessas pessoas
--   desde, ate (data): período, pela data da mensagem (fuso de São Paulo)
--   tipo: 'conversa' (fora de thread), 'thread' (respostas em thread) ou 'link' (com link)
--   objeto_id (text): canais de sistema daquele objeto (ex.: código do terreno)
--   arquivados (bool, padrão false): inclui canais arquivados
--   nao_lidas (bool): só as não lidas
--   ordem: 'relevancia' (padrão) ou 'recentes'
create function chat.buscar(p_texto text, p_filtros jsonb default '{}', p_limite int default 30)
returns table (id bigint, canal_id uuid, fio_id bigint, autor_id uuid, autor_nome text, autor_email text,
               autor_foto text, texto text, criado_em timestamptz, nota real)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_eu uuid := chat._eu();
  f jsonb := coalesce(p_filtros, '{}');
  v_termos text[];
  v_pads text[];
  v_maior text;
  v_canais uuid[] := case when jsonb_typeof(f->'canais') = 'array' then array(select jsonb_array_elements_text(f->'canais'))::uuid[] end;
  v_subs boolean := coalesce((f->>'subcanais')::boolean, false);
  v_fio bigint := (f->>'fio')::bigint;
  v_onde text[] := case when jsonb_typeof(f->'onde') = 'array' then array(select jsonb_array_elements_text(f->'onde')) end;
  v_de uuid[] := case when jsonb_typeof(f->'de') = 'array' then array(select jsonb_array_elements_text(f->'de'))::uuid[] end;
  v_com uuid[] := case when jsonb_typeof(f->'com') = 'array' then array(select jsonb_array_elements_text(f->'com'))::uuid[] end;
  v_men uuid[] := case when jsonb_typeof(f->'menciona') = 'array' then array(select jsonb_array_elements_text(f->'menciona'))::uuid[] end;
  v_desde date := (f->>'desde')::date;
  v_ate date := (f->>'ate')::date;
  v_tipo text := f->>'tipo';
  v_objeto text := nullif(f->>'objeto_id', '');
  v_arq boolean := coalesce((f->>'arquivados')::boolean, false);
  v_nl boolean := coalesce((f->>'nao_lidas')::boolean, false);
  v_recentes boolean := f->>'ordem' = 'recentes';
begin
  v_termos := array(select distinct t from unnest(regexp_split_to_array(chat.normalizar(btrim(p_texto)), '\s+')) t
                     where length(t) >= 2);
  if cardinality(v_termos) = 0 then return; end if;
  v_pads := array(select '%' || replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_') || '%' from unnest(v_termos) t);
  -- a palavra mais longa vai no LIKE simples, que usa o índice de trigramas
  select p into v_maior from unnest(v_pads) p order by length(p) desc limit 1;

  return query
  select x.id, x.canal_id, x.fio_id, x.autor_id, p.nome, p.email, p.foto_url, x.texto, x.criado_em,
         (select sum(extensions.word_similarity(t, chat.normalizar(x.texto))) from unnest(v_termos) t)::real as nota
    from chat.mensagens x
    join chat.canais c on c.id = x.canal_id
    left join chat.canais cp on cp.id = c.pai_id
    join chat.membros m on m.canal_id = x.canal_id and m.pessoa_id = v_eu
    join pessoas.pessoas p on p.id = x.autor_id
   where x.texto is not null and x.apagado_em is null
     and chat.normalizar(x.texto) like v_maior
     and chat.normalizar(x.texto) like all (v_pads)
     and ((coalesce(cardinality(v_canais), 0) = 0 and coalesce(cardinality(v_onde), 0) = 0)
          or c.id = any (v_canais) or (v_subs and c.pai_id = any (v_canais))
          or ('canais' = any (v_onde) and c.tipo in ('canal', 'sistema'))
          or ('conversas' = any (v_onde) and c.tipo in ('individual', 'grupo')))
     and (v_fio is null or x.id = v_fio or x.fio_id = v_fio)
     and (v_de is null or cardinality(v_de) = 0 or x.autor_id = any (v_de))
     and (v_com is null or cardinality(v_com) = 0 or not exists (
           select 1 from unnest(v_com) q where not exists (select 1 from chat.membros mm where mm.canal_id = c.id and mm.pessoa_id = q)))
     and (v_men is null or cardinality(v_men) = 0 or exists (
           select 1 from chat.mencoes mc where mc.mensagem_id = x.id and mc.pessoa_id = any (v_men)))
     and (v_desde is null or (x.criado_em at time zone 'America/Sao_Paulo')::date >= v_desde)
     and (v_ate is null or (x.criado_em at time zone 'America/Sao_Paulo')::date <= v_ate)
     and (v_tipo is null or (v_tipo = 'conversa' and x.fio_id is null) or (v_tipo = 'thread' and x.fio_id is not null)
                         or (v_tipo = 'link' and x.texto ~* 'https?://'))
     and (v_objeto is null or c.objeto_id = v_objeto)
     and (v_arq or (c.arquivado_em is null and cp.arquivado_em is null))
     and (not v_nl or (x.autor_id <> v_eu and case when x.fio_id is null then x.id > m.lido_ate
           else x.id > coalesce((select fl.lido_ate from chat.fios_lidos fl where fl.fio_id = x.fio_id and fl.pessoa_id = v_eu), 0)
                and chat._segue_fio(x.fio_id, v_eu) end))
   order by case when v_recentes then 0 else
              (select sum(extensions.word_similarity(t, chat.normalizar(x.texto))) from unnest(v_termos) t) end desc,
            x.id desc
   limit least(greatest(coalesce(p_limite, 30), 1), 200);
end $$;

revoke all on function chat.normalizar(text), chat.buscar(text, jsonb, int) from public, anon, authenticated;
grant execute on function chat.buscar(text, jsonb, int) to authenticated;
