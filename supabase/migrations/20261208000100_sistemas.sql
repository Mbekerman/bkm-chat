-- Chat central para os sistemas da BKM (fase 2a; desenho aprovado pelo Moises em 8/dez/2026; ver
-- docs/adr/0002-chat-central-para-sistemas.md). O chat não conhece nenhum sistema: cada sistema
-- (Terrenos, ERP, CRM...) fala com ele pela mesma "tomada", com uma chave própria, e diz:
--   - que tipos de objeto tem (terreno, pedido de compra, tratativa...), com nome, ícone e atalho
--     de citação (/t, /m, /pedido...), e se o tipo tem conversa e se pode ser citado;
--   - cada objeto: código, nome público curto, endereço para abrir no sistema, quem o vê e quem
--     administra a conversa dele, e o objeto de cima quando a conversa dele é um subcanal;
-- e o chat cuida do resto: a conversa do objeto nasce na primeira mensagem, com quem o vê; quem
-- perde o acesso sai; a citação mostra só o código e o nome público, e o clique abre o objeto no
-- sistema dono, que confere o acesso.

-- ---------------------------------------------------------------- tipos de objeto

create table chat.objeto_tipos (
  sistema    text not null references pessoas.sistemas(codigo),
  tipo       text not null check (tipo ~ '^[a-z][a-z0-9_]{0,39}$'),
  nome       text not null check (length(trim(nome)) between 1 and 40),
  -- nome de um ícone do chat (ex.: terreno, documento); sem ícone, o do sistema
  icone      text check (icone is null or icone ~ '^[a-z0-9_]{1,30}$'),
  -- atalho de citação, sem a barra: "t" vira /t; único entre os tipos ativos
  atalho     text check (atalho is null or atalho ~ '^[a-z][a-z0-9]{0,11}$'),
  tem_canal  boolean not null default false,
  citavel    boolean not null default false,
  ativo      boolean not null default true,
  atualizado_em timestamptz not null default now(),
  primary key (sistema, tipo)
);
create unique index objeto_tipos_atalho on chat.objeto_tipos (atalho) where atalho is not null and ativo;

-- O Terrenos é o primeiro cliente; os tipos dele já vêm cadastrados (ele pode mudá-los pela API).
insert into chat.objeto_tipos (sistema, tipo, nome, icone, atalho, tem_canal, citavel) values
  ('terrenos', 'terreno', 'Terreno', 'terreno', 't', true, true),
  ('terrenos', 'estudo_massa', 'Estudo de massa', 'predio', 'm', true, true),
  ('terrenos', 'viabilidade', 'Viabilidade', 'grafico', 'v', true, true);

-- ---------------------------------------------------------------- objetos

create table chat.objetos (
  sistema    text not null,
  tipo       text not null,
  objeto_id  text not null check (length(objeto_id) between 1 and 200),
  -- o que aparece na citação e no nome da conversa: código e nome público curto, neutros
  -- (decisão do Moises, 8/dez/2026: valores, fornecedor etc. só no sistema dono)
  codigo     text not null check (length(trim(codigo)) between 1 and 40),
  nome       text check (nome is null or length(nome) <= 120),
  url        text check (url is null or url ~ '^https://'),
  -- objeto de cima: a conversa deste vira subcanal da conversa dele (dois níveis só)
  pai_tipo   text,
  pai_id     text,
  -- restrito: só quem o vê cita; aberto: qualquer pessoa do chat cita
  restrito   boolean not null default true,
  ativo      boolean not null default true,
  atualizado_em timestamptz not null default now(),
  primary key (sistema, tipo, objeto_id),
  foreign key (sistema, tipo) references chat.objeto_tipos (sistema, tipo),
  foreign key (sistema, pai_tipo, pai_id) references chat.objetos (sistema, tipo, objeto_id),
  check ((pai_tipo is null) = (pai_id is null))
);

-- Quem vê o objeto no sistema dono (e por isso está na conversa dele) e quem a administra. Pelo
-- e-mail: a pessoa pode ainda não estar no cadastro ou no chat, e entra quando for habilitada.
create table chat.objeto_leitores (
  sistema    text not null,
  tipo       text not null,
  objeto_id  text not null,
  email      text not null check (email = lower(email) and email like '%@%'),
  admin      boolean not null default false,
  primary key (sistema, tipo, objeto_id, email),
  foreign key (sistema, tipo, objeto_id) references chat.objetos (sistema, tipo, objeto_id) on delete cascade
);
create index objeto_leitores_email on chat.objeto_leitores (email);

-- ---------------------------------------------------------------- objeto também no subcanal

-- Até aqui o subcanal copiava o objeto do canal de cima. Agora cada subcanal pode ter o próprio
-- objeto (o estudo dentro do canal do terreno), e o subcanal criado à mão fica sem objeto.
update chat.canais set objeto_tipo = null, objeto_id = null where pai_id is not null;
drop index chat.canais_objeto;
create unique index canais_objeto on chat.canais (sistema, objeto_tipo, objeto_id) where objeto_id is not null;

create or replace function chat.tg_niveis() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_pai chat.canais;
begin
  if new.pai_id is not null then
    select * into v_pai from chat.canais where id = new.pai_id;
    if v_pai.pai_id is not null then
      raise exception 'Não existe subcanal dentro de subcanal.' using errcode = '22023';
    end if;
    if v_pai.tipo not in ('canal', 'sistema') then
      raise exception 'Conversa individual ou em grupo não tem subcanal.' using errcode = '22023';
    end if;
    new.tipo := v_pai.tipo;
    new.sistema := v_pai.sistema;
    if new.objeto_id is null then new.objeto_tipo := null; end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- chaves dos sistemas

-- Uma chave por sistema (ou mais, para trocar sem parar). Só o resumo (sha256) fica guardado; a
-- chave aparece uma vez, ao ser criada. Vai no cabeçalho x-chat-chave de cada chamada da API.
create table chat.chaves (
  id          uuid primary key default gen_random_uuid(),
  sistema     text not null references pessoas.sistemas(codigo),
  nome        text not null check (length(trim(nome)) between 1 and 80),
  prefixo     text not null,
  resumo      text not null unique,
  criada_por  uuid references pessoas.pessoas(id),
  criada_em   timestamptz not null default now(),
  usada_em    timestamptz,
  revogada_em timestamptz
);

create function chat.criar_chave(p_sistema text, p_nome text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_chave text; v_pref text;
begin
  if not pessoas.eh_administrador() then
    raise exception 'Só o administrador do cadastro cria chaves.' using errcode = '42501';
  end if;
  if p_sistema = 'chat' or not exists (select 1 from pessoas.sistemas where codigo = p_sistema) then
    raise exception 'Sistema desconhecido.' using errcode = '22023';
  end if;
  v_pref := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_chave := 'bkmchat_' || p_sistema || '_' || v_pref || '_'
          || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into chat.chaves (sistema, nome, prefixo, resumo, criada_por)
  values (p_sistema, trim(p_nome), v_pref, encode(sha256(convert_to(v_chave, 'UTF8')), 'hex'), pessoas.eu());
  return v_chave;
end $$;

create function chat.revogar_chave(p_chave uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not pessoas.eh_administrador() then
    raise exception 'Só o administrador do cadastro revoga chaves.' using errcode = '42501';
  end if;
  update chat.chaves set revogada_em = coalesce(revogada_em, now()) where id = p_chave;
end $$;

-- O sistema da chamada, pela chave do cabeçalho; senão, erro.
create function chat._sistema() returns text
language plpgsql security definer set search_path = '' as $$
declare v_chave text; v_sis text; v_id uuid;
begin
  v_chave := nullif(current_setting('request.headers', true), '')::json->>'x-chat-chave';
  if v_chave is not null then
    select k.id, k.sistema into v_id, v_sis from chat.chaves k
     where k.resumo = encode(sha256(convert_to(v_chave, 'UTF8')), 'hex') and k.revogada_em is null;
  end if;
  if v_sis is null then raise exception 'Chave de sistema inválida.' using errcode = '42501'; end if;
  update chat.chaves set usada_em = now() where id = v_id and (usada_em is null or usada_em < now() - interval '1 minute');
  return v_sis;
end $$;

-- ---------------------------------------------------------------- membros da conversa do objeto

-- Põe a conversa do objeto em dia com a lista do sistema: quem vê e está habilitado no chat entra
-- (sem ir para a barra lateral); quem entrou pelo sistema e não vê mais sai; o papel de quem está
-- na lista segue a marca de administrador. Quem o administrador chamou para a conversa (só no
-- chat) fica. Subcanal tem os membros do canal de cima, então só o canal de cima se acerta.
create function chat._sincronizar(p_sistema text, p_tipo text, p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_canal uuid;
begin
  select id into v_canal from chat.canais
   where sistema = p_sistema and objeto_tipo = p_tipo and objeto_id = p_id and pai_id is null;
  if v_canal is null then return; end if;
  delete from chat.membros m using pessoas.pessoas p
   where m.canal_id = v_canal and p.id = m.pessoa_id and m.origem = 'sistema'
     and not exists (select 1 from chat.objeto_leitores l
                      where l.sistema = p_sistema and l.tipo = p_tipo and l.objeto_id = p_id and l.email = p.email);
  insert into chat.membros (canal_id, pessoa_id, papel, origem, na_barra)
  select v_canal, p.id, case when l.admin then 'admin' else 'membro' end, 'sistema', false
    from chat.objeto_leitores l
    join pessoas.pessoas p on p.email = l.email and p.ativo
    join pessoas.habilitacoes h on h.pessoa_id = p.id and h.sistema = 'chat'
   where l.sistema = p_sistema and l.tipo = p_tipo and l.objeto_id = p_id
  on conflict (canal_id, pessoa_id) do nothing;
  update chat.membros m set papel = case when l.admin then 'admin' else 'membro' end
    from pessoas.pessoas p, chat.objeto_leitores l
   where m.canal_id = v_canal and p.id = m.pessoa_id and l.email = p.email
     and l.sistema = p_sistema and l.tipo = p_tipo and l.objeto_id = p_id
     and m.papel is distinct from case when l.admin then 'admin' else 'membro' end;
  -- quem entrou pelo sistema e deixou de ser administrador na lista volta a membro
  update chat.membros m set papel = 'membro'
   where m.canal_id = v_canal and m.origem = 'sistema' and m.papel = 'admin'
     and not exists (select 1 from pessoas.pessoas p join chat.objeto_leitores l on l.email = p.email
                      where p.id = m.pessoa_id and l.sistema = p_sistema and l.tipo = p_tipo
                        and l.objeto_id = p_id and l.admin);
end $$;

-- ---------------------------------------------------------------- API dos sistemas (chave no cabeçalho)

-- Cadastra ou muda um tipo de objeto do próprio sistema.
create function chat.api_tipo(p_tipo text, p_nome text, p_icone text default null, p_atalho text default null,
                              p_tem_canal boolean default false, p_citavel boolean default false, p_ativo boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare v_sis text := chat._sistema();
begin
  if p_atalho is not null and exists (select 1 from chat.objeto_tipos
       where atalho = lower(p_atalho) and ativo and (sistema, tipo) <> (v_sis, p_tipo)) then
    raise exception 'O atalho /% já é de outro tipo.', lower(p_atalho) using errcode = '23505';
  end if;
  insert into chat.objeto_tipos (sistema, tipo, nome, icone, atalho, tem_canal, citavel, ativo)
  values (v_sis, p_tipo, trim(p_nome), p_icone, lower(p_atalho), p_tem_canal, p_citavel, p_ativo)
  on conflict (sistema, tipo) do update set nome = excluded.nome, icone = excluded.icone, atalho = excluded.atalho,
    tem_canal = excluded.tem_canal, citavel = excluded.citavel, ativo = excluded.ativo, atualizado_em = now();
end $$;

-- Cadastra ou atualiza um objeto. p_leitores e p_admins são e-mails; nulos = não mexe na lista.
-- Os administradores entram também como leitores. Inativo arquiva a conversa (e os subcanais);
-- ativo de novo a desarquiva. O nome da conversa acompanha o código e o nome público.
create function chat.api_objeto(p_tipo text, p_id text, p_codigo text, p_nome text default null, p_url text default null,
                                p_leitores text[] default null, p_admins text[] default null,
                                p_pai_tipo text default null, p_pai_id text default null,
                                p_restrito boolean default true, p_ativo boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare v_sis text := chat._sistema(); t chat.objeto_tipos; v_canal chat.canais;
begin
  select * into t from chat.objeto_tipos where sistema = v_sis and tipo = p_tipo;
  if t.tipo is null then raise exception 'Tipo % não cadastrado.', p_tipo using errcode = '22023'; end if;
  if p_pai_id is not null then
    if not exists (select 1 from chat.objetos where sistema = v_sis and tipo = p_pai_tipo and objeto_id = p_pai_id) then
      raise exception 'Objeto de cima não cadastrado.' using errcode = '22023';
    end if;
    if exists (select 1 from chat.objetos where sistema = v_sis and tipo = p_pai_tipo and objeto_id = p_pai_id and pai_id is not null) then
      raise exception 'O objeto de cima já é de um nível abaixo: só dois níveis.' using errcode = '22023';
    end if;
  end if;
  insert into chat.objetos (sistema, tipo, objeto_id, codigo, nome, url, pai_tipo, pai_id, restrito, ativo)
  values (v_sis, p_tipo, p_id, trim(p_codigo), nullif(trim(p_nome), ''), p_url, p_pai_tipo, p_pai_id, p_restrito, p_ativo)
  on conflict (sistema, tipo, objeto_id) do update set codigo = excluded.codigo, nome = excluded.nome, url = excluded.url,
    pai_tipo = excluded.pai_tipo, pai_id = excluded.pai_id, restrito = excluded.restrito, ativo = excluded.ativo,
    atualizado_em = now();
  if p_leitores is not null or p_admins is not null then
    if p_leitores is not null then
      delete from chat.objeto_leitores where sistema = v_sis and tipo = p_tipo and objeto_id = p_id
         and email <> all (select lower(trim(x)) from unnest(p_leitores || coalesce(p_admins, '{}')) x);
    end if;
    insert into chat.objeto_leitores (sistema, tipo, objeto_id, email, admin)
    select v_sis, p_tipo, p_id, e, bool_or(a)
      from (select lower(trim(x)) e, false a from unnest(coalesce(p_leitores, '{}')) x
            union all select lower(trim(x)), true from unnest(coalesce(p_admins, '{}')) x) s
     where e like '%@%' group by e
    on conflict (sistema, tipo, objeto_id, email) do update
      set admin = case when p_admins is null then chat.objeto_leitores.admin else excluded.admin end;
    if p_admins is not null then
      update chat.objeto_leitores set admin = false
       where sistema = v_sis and tipo = p_tipo and objeto_id = p_id and admin
         and email <> all (select lower(trim(x)) from unnest(p_admins) x);
    end if;
    perform chat._sincronizar(v_sis, p_tipo, p_id);
  end if;
  select * into v_canal from chat.canais where sistema = v_sis and objeto_tipo = p_tipo and objeto_id = p_id;
  if v_canal.id is not null then
    update chat.canais set nome = left(t.nome || ' ' || trim(p_codigo) || coalesce(' · ' || nullif(trim(p_nome), ''), ''), 80)
     where id = v_canal.id;
    if p_ativo = (v_canal.arquivado_em is not null) then
      update chat.canais set arquivado_em = case when p_ativo then null else now() end, arquivado_por = null
       where id = v_canal.id or (v_canal.pai_id is null and pai_id = v_canal.id);
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------- conversa do objeto (quem usa)

-- A conversa do objeto para quem o vê: devolve a que existe ou, com p_criar, cria (a conversa nasce
-- na primeira mensagem: o chat embutido no sistema pede com p_criar só ao enviar). A do objeto
-- de baixo nasce como subcanal da do objeto de cima, que nasce junto se preciso.
create function chat.canal_do_objeto(p_sistema text, p_tipo text, p_id text, p_criar boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); o chat.objetos; t chat.objeto_tipos; v_canal uuid; v_pai uuid;
begin
  select * into o from chat.objetos where sistema = p_sistema and tipo = p_tipo and objeto_id = p_id;
  select * into t from chat.objeto_tipos where sistema = p_sistema and tipo = p_tipo;
  if o.objeto_id is null or not t.tem_canal or not exists (
       select 1 from chat.objeto_leitores l join pessoas.pessoas p on p.email = l.email
        where l.sistema = p_sistema and l.tipo = coalesce(o.pai_tipo, p_tipo) and l.objeto_id = coalesce(o.pai_id, p_id)
          and p.id = v_eu) then
    raise exception 'Você não tem acesso a esta conversa.' using errcode = '42501';
  end if;
  select id into v_canal from chat.canais where sistema = p_sistema and objeto_tipo = p_tipo and objeto_id = p_id;
  if v_canal is not null or not p_criar then
    if v_canal is not null then perform chat._sincronizar(p_sistema, coalesce(o.pai_tipo, p_tipo), coalesce(o.pai_id, p_id)); end if;
    return v_canal;
  end if;
  if not o.ativo then raise exception 'Objeto inativo: a conversa está arquivada.' using errcode = '22023'; end if;
  if o.pai_id is not null then
    v_pai := chat.canal_do_objeto(p_sistema, o.pai_tipo, o.pai_id, true);
    insert into chat.canais (tipo, pai_id, nome, sistema, objeto_tipo, objeto_id, criado_por)
    values ('sistema', v_pai, left(t.nome || ' ' || o.codigo || coalesce(' · ' || o.nome, ''), 80), p_sistema, p_tipo, p_id, v_eu)
    returning id into v_canal;
  else
    insert into chat.canais (tipo, nome, sistema, objeto_tipo, objeto_id, criado_por)
    values ('sistema', left(t.nome || ' ' || o.codigo || coalesce(' · ' || o.nome, ''), 80), p_sistema, p_tipo, p_id, v_eu)
    returning id into v_canal;
    perform chat._sincronizar(p_sistema, p_tipo, p_id);
  end if;
  return v_canal;
end $$;

-- ---------------------------------------------------------------- citações

create table chat.citacoes (
  mensagem_id bigint not null references chat.mensagens(id),
  sistema     text not null,
  tipo        text not null,
  objeto_id   text not null,
  -- o texto da citação na mensagem ("Terreno A123"), guardado como foi escrito
  rotulo      text not null,
  primary key (mensagem_id, sistema, tipo, objeto_id),
  foreign key (sistema, tipo, objeto_id) references chat.objetos (sistema, tipo, objeto_id)
);

-- Pode citar: tipo citável e ativo, objeto ativo, e aberto ou visto pela pessoa.
create function chat._pode_citar(p_pessoa uuid, p_sistema text, p_tipo text, p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from chat.objetos o join chat.objeto_tipos t on t.sistema = o.sistema and t.tipo = o.tipo
     where o.sistema = p_sistema and o.tipo = p_tipo and o.objeto_id = p_id and o.ativo and t.ativo and t.citavel
       and (not o.restrito or exists (
         select 1 from chat.objeto_leitores l join pessoas.pessoas p on p.email = l.email
          where l.sistema = o.sistema and l.tipo = coalesce(o.pai_tipo, o.tipo) and l.objeto_id = coalesce(o.pai_id, o.objeto_id)
            and p.id = p_pessoa)))
$$;

-- p_citacoes: [{ sistema, tipo, id }]. Recusa o que a pessoa não pode citar.
create function chat._citar(p_msg bigint, p_autor uuid, p_citacoes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare c jsonb; o chat.objetos; t chat.objeto_tipos;
begin
  if jsonb_typeof(coalesce(p_citacoes, '[]')) <> 'array' then raise exception 'Citações inválidas.' using errcode = '22023'; end if;
  if jsonb_array_length(coalesce(p_citacoes, '[]')) > 20 then raise exception 'No máximo 20 citações por mensagem.' using errcode = '22023'; end if;
  for c in select * from jsonb_array_elements(coalesce(p_citacoes, '[]')) loop
    if not chat._pode_citar(p_autor, c->>'sistema', c->>'tipo', c->>'id') then
      raise exception 'Você não pode citar esse item.' using errcode = '42501';
    end if;
    select * into o from chat.objetos where sistema = c->>'sistema' and tipo = c->>'tipo' and objeto_id = c->>'id';
    select * into t from chat.objeto_tipos where sistema = o.sistema and tipo = o.tipo;
    insert into chat.citacoes (mensagem_id, sistema, tipo, objeto_id, rotulo)
    values (p_msg, o.sistema, o.tipo, o.objeto_id, t.nome || ' ' || o.codigo)
    on conflict do nothing;
  end loop;
end $$;

-- Tipos que a pessoa pode citar, para a lista do /.
create function chat.tipos_citaveis()
returns table (sistema text, tipo text, nome text, icone text, atalho text, sistema_nome text)
language sql stable security definer set search_path = '' as $$
  select t.sistema, t.tipo, t.nome, t.icone, t.atalho, s.nome
    from chat.objeto_tipos t join pessoas.sistemas s on s.codigo = t.sistema
   where t.ativo and t.citavel and t.atalho is not null and pessoas.habilitado('chat')
   order by t.atalho
$$;

-- Busca do que a pessoa pode citar de um tipo, pelo código ou pelo nome público.
create function chat.buscar_citaveis(p_sistema text, p_tipo text, p_termo text default '', p_limite int default 8)
returns table (sistema text, tipo text, id text, codigo text, nome text, rotulo text)
language plpgsql stable security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); v_t text := chat.normalizar(coalesce(p_termo, ''));
begin
  return query
  select o.sistema, o.tipo, o.objeto_id, o.codigo, o.nome, t.nome || ' ' || o.codigo
    from chat.objetos o join chat.objeto_tipos t on t.sistema = o.sistema and t.tipo = o.tipo
   where o.sistema = p_sistema and o.tipo = p_tipo
     and (v_t = '' or chat.normalizar(o.codigo || ' ' || coalesce(o.nome, '')) like '%' || v_t || '%')
     and chat._pode_citar(v_eu, o.sistema, o.tipo, o.objeto_id)
   order by (chat.normalizar(o.codigo) like v_t || '%') desc, o.codigo
   limit least(greatest(coalesce(p_limite, 8), 1), 30);
end $$;

-- enviar e editar ganham as citações; encaminhar as leva junto.
drop function chat.enviar(uuid, text, uuid[], bigint, bigint, jsonb, jsonb);
create function chat.enviar(p_canal uuid, p_texto text, p_mencoes uuid[] default '{}',
                            p_resposta_a bigint default null, p_fio bigint default null, p_anexos jsonb default '[]',
                            p_local jsonb default null, p_citacoes jsonb default '[]')
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal); v_id bigint; a jsonb; o record; n int := 0; v_local jsonb;
begin
  if chat._papel(p_canal, v_eu) is null then raise exception 'Você não está nesta conversa.' using errcode = '42501'; end if;
  if c.arquivado_em is not null then raise exception 'Canal arquivado: não recebe mensagens.' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p_anexos, '[]')) <> 'array' then raise exception 'Anexos inválidos.' using errcode = '22023'; end if;
  n := jsonb_array_length(coalesce(p_anexos, '[]'));
  if n > 10 then raise exception 'No máximo 10 anexos por mensagem.' using errcode = '22023'; end if;
  if p_local is not null then
    begin
      v_local := jsonb_build_object('lat', round((p_local->>'lat')::numeric, 6), 'lng', round((p_local->>'lng')::numeric, 6),
                                    'precisao', round(nullif(p_local->>'precisao', '')::numeric));
    exception when others then raise exception 'Localização inválida.' using errcode = '22023';
    end;
    if v_local->>'lat' is null or v_local->>'lng' is null
       or (v_local->>'lat')::numeric not between -90 and 90 or (v_local->>'lng')::numeric not between -180 and 180 then
      raise exception 'Localização inválida.' using errcode = '22023';
    end if;
  end if;
  if coalesce(trim(p_texto), '') = '' and n = 0 and v_local is null then raise exception 'Mensagem vazia.' using errcode = '22023'; end if;
  if p_resposta_a is not null and not exists (select 1 from chat.mensagens where id = p_resposta_a and canal_id = p_canal) then
    raise exception 'A mensagem respondida não é desta conversa.' using errcode = '22023';
  end if;
  if p_fio is not null and not exists (select 1 from chat.mensagens where id = p_fio and canal_id = p_canal and fio_id is null) then
    raise exception 'O fio não é desta conversa.' using errcode = '22023';
  end if;
  insert into chat.mensagens (canal_id, autor_id, texto, resposta_a, fio_id, local)
  values (p_canal, v_eu, nullif(trim(p_texto), ''), p_resposta_a, p_fio, v_local) returning id into v_id;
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
  perform chat._citar(v_id, v_eu, p_citacoes);
  update chat.canais set ultima_em = now() where id in (p_canal, c.pai_id);
  update chat.membros set na_barra = true where canal_id = coalesce(c.pai_id, c.id) and pessoa_id = v_eu;
  update chat.membros set lido_ate = greatest(lido_ate, v_id) where canal_id = p_canal and pessoa_id = v_eu;
  return v_id;
end $$;

drop function chat.editar(bigint, text, uuid[]);
create function chat.editar(p_mensagem bigint, p_texto text, p_mencoes uuid[] default '{}', p_citacoes jsonb default '[]')
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); m chat.mensagens;
begin
  select * into m from chat.mensagens where id = p_mensagem;
  if m.id is null or not chat.membro(m.canal_id) then raise exception 'Mensagem não encontrada.' using errcode = 'P0002'; end if;
  if m.autor_id <> v_eu then raise exception 'Só quem escreveu edita.' using errcode = '42501'; end if;
  if m.apagado_em is not null then raise exception 'Mensagem apagada não se edita.' using errcode = '22023'; end if;
  if coalesce(trim(p_texto), '') = '' then raise exception 'Mensagem vazia: para tirar, apague.' using errcode = '22023'; end if;
  if p_texto <> coalesce(m.texto, '') then
    insert into chat.versoes (mensagem_id, texto, motivo) values (m.id, coalesce(m.texto, ''), 'editou');
    update chat.mensagens set texto = p_texto, editado_em = clock_timestamp() where id = m.id;
  end if;
  perform chat._mencionar(m.id, m.canal_id, v_eu, p_mencoes);
  perform chat._citar(m.id, v_eu, p_citacoes);
end $$;

create or replace function chat.encaminhar(p_mensagens bigint[], p_canais uuid[])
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
    for m in select * from chat.mensagens where id = any(v_msgs) order by id loop
      insert into chat.mensagens (canal_id, autor_id, texto, local, encaminhada_de, autor_original_id)
      values (d, v_eu, m.texto, m.local, m.id, coalesce(m.autor_original_id, m.autor_id)) returning id into v_id;
      insert into chat.anexos (mensagem_id, caminho, nome, tipo, tamanho, largura, altura)
      select v_id, a.caminho, a.nome, a.tipo, a.tamanho, a.largura, a.altura
        from chat.anexos a where a.mensagem_id = m.id order by a.id;
      -- a citação vai junto como foi escrita (só código e nome público)
      insert into chat.citacoes (mensagem_id, sistema, tipo, objeto_id, rotulo)
      select v_id, ci.sistema, ci.tipo, ci.objeto_id, ci.rotulo from chat.citacoes ci where ci.mensagem_id = m.id;
      n := n + 1;
    end loop;
    update chat.canais set ultima_em = now() where id in (d, c.pai_id);
    update chat.membros set na_barra = true where canal_id = coalesce(c.pai_id, c.id) and pessoa_id = v_eu;
    update chat.membros set lido_ate = greatest(lido_ate, v_id) where canal_id = d and pessoa_id = v_eu;
  end loop;
  return n;
end $$;

-- Citações da mensagem como a conversa as mostra: o rótulo escrito, o nome público e o endereço
-- atuais e o ícone do tipo. Só para quem está na conversa.
create function chat.citacoes_da(p_msg bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('sistema', ci.sistema, 'tipo', ci.tipo, 'id', ci.objeto_id,
           'rotulo', ci.rotulo, 'nome', o.nome, 'url', o.url, 'icone', t.icone, 'ativo', o.ativo and t.ativo)
           order by ci.rotulo), '[]')
    from chat.citacoes ci
    join chat.mensagens x on x.id = ci.mensagem_id
    join chat.objetos o on o.sistema = ci.sistema and o.tipo = ci.tipo and o.objeto_id = ci.objeto_id
    join chat.objeto_tipos t on t.sistema = ci.sistema and t.tipo = ci.tipo
   where ci.mensagem_id = p_msg and chat.membro(x.canal_id)
$$;

-- A vista ganha as citações: rótulo, nome público e endereço atuais, o ícone do tipo.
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
         coalesce(x.autor_original_id <> x.autor_id, false) as encaminhada,
         case when x.apagado_em is null then chat.citacoes_da(x.id) else '[]' end as citacoes
    from chat.mensagens x join pessoas.pessoas p on p.id = x.autor_id;

-- ---------------------------------------------------------------- permissões

alter table chat.objeto_tipos    enable row level security;
alter table chat.objetos         enable row level security;
alter table chat.objeto_leitores enable row level security;
alter table chat.chaves          enable row level security;
alter table chat.citacoes        enable row level security;
-- o front só lê citações das conversas em que está (o resto passa pelas funções)
create policy ler on chat.citacoes for select to authenticated
  using (exists (select 1 from chat.mensagens x where x.id = mensagem_id and chat.membro(x.canal_id)));
revoke all on chat.objeto_tipos, chat.objetos, chat.objeto_leitores, chat.chaves, chat.citacoes from public, anon, authenticated;
grant select on chat.citacoes, chat.v_mensagens to authenticated;

revoke all on function
  chat.criar_chave(text, text), chat.revogar_chave(uuid), chat._sistema(), chat._sincronizar(text, text, text),
  chat.api_tipo(text, text, text, text, boolean, boolean, boolean),
  chat.api_objeto(text, text, text, text, text, text[], text[], text, text, boolean, boolean),
  chat.canal_do_objeto(text, text, text, boolean), chat._pode_citar(uuid, text, text, text),
  chat._citar(bigint, uuid, jsonb), chat.tipos_citaveis(), chat.buscar_citaveis(text, text, text, int),
  chat.enviar(uuid, text, uuid[], bigint, bigint, jsonb, jsonb, jsonb), chat.editar(bigint, text, uuid[], jsonb),
  chat.encaminhar(bigint[], uuid[]), chat.citacoes_da(bigint), chat.tg_niveis()
from public, anon, authenticated;
-- pessoas logadas
grant execute on function
  chat.criar_chave(text, text), chat.revogar_chave(uuid), chat.canal_do_objeto(text, text, text, boolean),
  chat.tipos_citaveis(), chat.buscar_citaveis(text, text, text, int),
  chat.enviar(uuid, text, uuid[], bigint, bigint, jsonb, jsonb, jsonb), chat.editar(bigint, text, uuid[], jsonb),
  chat.encaminhar(bigint[], uuid[]), chat.citacoes_da(bigint)
to authenticated;
-- sistemas: chamam com a chave pública do Supabase (papel anon) e a chave do sistema no cabeçalho
-- x-chat-chave, conferida por chat._sistema() em cada função
grant usage on schema chat to anon;
grant execute on function
  chat.api_tipo(text, text, text, text, boolean, boolean, boolean),
  chat.api_objeto(text, text, text, text, text, text[], text[], text, text, boolean, boolean)
to anon, authenticated;
