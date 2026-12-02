-- Conversas do BKM Chat (fase 1; decisões do Moises, 2/dez/2026; ver docs/arquitetura.md).
-- Três tipos de conversa:
--   canal       criado por uma pessoa, com nome, administradores e convites;
--   sistema     criado por um sistema da BKM para um objeto dele ("terrenos, terreno, A123"),
--               com a lista de quem vê mandada pelo sistema (a ligação entra na fase 2);
--   individual  duas pessoas; grupo: três ou mais, sem nome obrigatório.
-- Canal e canal de sistema podem ter subcanais, um nível só. O subcanal tem os mesmos membros do
-- canal de cima (quem entra no canal entra em todos os subcanais dele).
-- Regras: só quem está na conversa a lê; o @ só vale para quem está na conversa; mensagem nunca é
-- apagada de verdade (apagar deixa "Mensagem apagada" e guarda o texto em versoes, como a edição).
-- Toda escrita passa pelas funções abaixo; o front só lê.

create schema if not exists chat;

create table chat.canais (
  id            uuid primary key default gen_random_uuid(),
  tipo          text not null check (tipo in ('canal', 'sistema', 'individual', 'grupo')),
  pai_id        uuid references chat.canais(id),
  nome          text check (nome is null or length(trim(nome)) between 1 and 80),
  descricao     text check (descricao is null or length(descricao) <= 500),
  -- canal de sistema: quem é o dono e de que objeto ("terrenos", "terreno", "A123")
  sistema       text references pessoas.sistemas(codigo),
  objeto_tipo   text,
  objeto_id     text,
  criado_por    uuid references pessoas.pessoas(id),
  criado_em     timestamptz not null default now(),
  arquivado_em  timestamptz,
  arquivado_por uuid references pessoas.pessoas(id),
  ultima_em     timestamptz not null default now(),
  check ((tipo = 'sistema') = (sistema is not null and objeto_tipo is not null and objeto_id is not null)
         or pai_id is not null),
  check (tipo in ('canal', 'sistema') or pai_id is null),
  check (tipo not in ('canal') or nome is not null)
);
-- Um canal de sistema por objeto; subcanais com nome único dentro do canal.
create unique index canais_objeto on chat.canais (sistema, objeto_tipo, objeto_id) where pai_id is null and tipo = 'sistema';
create unique index canais_subnome on chat.canais (pai_id, lower(nome)) where pai_id is not null;
create index canais_pai on chat.canais (pai_id);

create table chat.membros (
  canal_id   uuid not null references chat.canais(id) on delete cascade,
  pessoa_id  uuid not null references pessoas.pessoas(id),
  papel      text not null default 'membro' check (papel in ('admin', 'membro')),
  origem     text not null default 'convite' check (origem in ('criou', 'convite', 'sistema', 'conversa')),
  -- aparece na barra lateral: canal criado por pessoas e conversa sempre; canal de sistema só
  -- depois que a pessoa escreve, é marcada ou clica em Seguir
  na_barra   boolean not null default true,
  -- última mensagem lida (as de número maior contam como não lidas)
  lido_ate   bigint not null default 0,
  avisos     text not null default 'tudo' check (avisos in ('tudo', 'mencoes', 'nada')),
  entrou_em  timestamptz not null default now(),
  primary key (canal_id, pessoa_id)
);
create index membros_pessoa on chat.membros (pessoa_id);

create table chat.mensagens (
  id          bigint generated always as identity primary key,
  canal_id    uuid not null references chat.canais(id),
  autor_id    uuid not null references pessoas.pessoas(id),
  -- nulo depois de apagada (o texto vai para versoes)
  texto       text check (texto is null or length(texto) between 1 and 20000),
  -- citação, como o "responder" do WhatsApp
  resposta_a  bigint references chat.mensagens(id),
  -- resposta em fio (painel ao lado): a mensagem raiz do fio
  fio_id      bigint references chat.mensagens(id),
  criado_em   timestamptz not null default clock_timestamp(),
  editado_em  timestamptz,
  apagado_em  timestamptz,
  apagado_por uuid references pessoas.pessoas(id)
);
create index mensagens_canal on chat.mensagens (canal_id, id desc) where fio_id is null;
create index mensagens_fio on chat.mensagens (fio_id, id) where fio_id is not null;

-- Texto anterior de cada edição e o texto de quem apagou. Só o autor lê.
create table chat.versoes (
  id          bigint generated always as identity primary key,
  mensagem_id bigint not null references chat.mensagens(id),
  texto       text not null,
  motivo      text not null check (motivo in ('editou', 'apagou')),
  em          timestamptz not null default clock_timestamp()
);
create index versoes_mensagem on chat.versoes (mensagem_id);

create table chat.mencoes (
  mensagem_id bigint not null references chat.mensagens(id),
  pessoa_id   uuid not null references pessoas.pessoas(id),
  primary key (mensagem_id, pessoa_id)
);
create index mencoes_pessoa on chat.mencoes (pessoa_id);

-- ---------------------------------------------------------------- funções internas

-- A pessoa logada, ativa e habilitada no chat; senão, erro.
create function chat._eu() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select p.id into v from pessoas.pessoas p
    join pessoas.habilitacoes h on h.pessoa_id = p.id and h.sistema = 'chat'
   where p.usuario_id = auth.uid() and p.ativo;
  if v is null then
    raise exception 'Você não está habilitado no BKM Chat.' using errcode = '42501';
  end if;
  return v;
end $$;

-- A pessoa logada está na conversa? (usada pela RLS, sem erro)
create function chat.membro(p_canal uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from chat.membros m join pessoas.pessoas p on p.id = m.pessoa_id
     where m.canal_id = p_canal and p.usuario_id = auth.uid() and p.ativo)
$$;

create function chat._papel(p_canal uuid, p_pessoa uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.papel from chat.membros m where m.canal_id = p_canal and m.pessoa_id = p_pessoa
$$;

create function chat._canal(p_canal uuid) returns chat.canais
language plpgsql stable security definer set search_path = '' as $$
declare c chat.canais;
begin
  select * into c from chat.canais where id = p_canal;
  if c.id is null then raise exception 'Conversa não encontrada.' using errcode = 'P0002'; end if;
  return c;
end $$;

-- Confere que todas as pessoas estão ativas e habilitadas no chat.
create function chat._habilitadas(p_pessoas uuid[]) returns void
language plpgsql stable security definer set search_path = '' as $$
declare v_fora text;
begin
  select string_agg(coalesce(p.nome, p.email, x::text), ', ') into v_fora
    from unnest(p_pessoas) x
    left join pessoas.pessoas p on p.id = x and p.ativo
   where not exists (select 1 from pessoas.habilitacoes h where h.pessoa_id = p.id and h.sistema = 'chat');
  if v_fora is not null then
    raise exception '% ainda não está habilitado no BKM Chat.', v_fora using errcode = '22023';
  end if;
end $$;

-- Membro do canal entra em todos os subcanais; sai deles junto; papel acompanha.
create function chat.tg_membros_sub() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into chat.membros (canal_id, pessoa_id, papel, origem, na_barra)
    select s.id, new.pessoa_id, new.papel, new.origem, true
      from chat.canais s where s.pai_id = new.canal_id
    on conflict do nothing;
    return new;
  elsif tg_op = 'UPDATE' then
    update chat.membros m set papel = new.papel
      from chat.canais s where s.pai_id = new.canal_id and m.canal_id = s.id and m.pessoa_id = new.pessoa_id;
    return new;
  else
    delete from chat.membros m using chat.canais s
     where s.pai_id = old.canal_id and m.canal_id = s.id and m.pessoa_id = old.pessoa_id;
    return old;
  end if;
end $$;
create trigger t_membros_sub after insert or delete or update of papel on chat.membros
  for each row execute function chat.tg_membros_sub();

-- Subcanal nasce com os membros do canal de cima.
create function chat.tg_subcanal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.pai_id is not null then
    insert into chat.membros (canal_id, pessoa_id, papel, origem, na_barra, entrou_em)
    select new.id, m.pessoa_id, m.papel, m.origem, true, m.entrou_em
      from chat.membros m where m.canal_id = new.pai_id;
  end if;
  return new;
end $$;
create trigger t_subcanal after insert on chat.canais for each row execute function chat.tg_subcanal();

-- Dois níveis só, e o subcanal é do mesmo tipo do canal de cima.
create function chat.tg_niveis() returns trigger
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
    new.sistema := v_pai.sistema; new.objeto_tipo := v_pai.objeto_tipo; new.objeto_id := v_pai.objeto_id;
  end if;
  return new;
end $$;
create trigger t_niveis before insert on chat.canais for each row execute function chat.tg_niveis();

-- ---------------------------------------------------------------- canais

-- Canal criado por uma pessoa: quem cria é administrador; os convidados entram como membros.
create function chat.criar_canal(p_nome text, p_descricao text default null, p_pessoas uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); v_id uuid;
begin
  if coalesce(trim(p_nome), '') = '' then raise exception 'Dê um nome ao canal.' using errcode = '22023'; end if;
  perform chat._habilitadas(p_pessoas);
  insert into chat.canais (tipo, nome, descricao, criado_por)
  values ('canal', trim(p_nome), nullif(trim(p_descricao), ''), v_eu) returning id into v_id;
  insert into chat.membros (canal_id, pessoa_id, papel, origem) values (v_id, v_eu, 'admin', 'criou');
  insert into chat.membros (canal_id, pessoa_id, origem)
  select v_id, x, 'convite' from unnest(p_pessoas) x where x <> v_eu on conflict do nothing;
  return v_id;
end $$;

-- Subcanal: qualquer membro do canal cria, com nome único dentro do canal.
create function chat.criar_subcanal(p_pai uuid, p_nome text, p_descricao text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); v_pai chat.canais := chat._canal(p_pai); v_id uuid;
begin
  if chat._papel(p_pai, v_eu) is null then raise exception 'Você não está neste canal.' using errcode = '42501'; end if;
  if v_pai.arquivado_em is not null then raise exception 'Canal arquivado.' using errcode = '22023'; end if;
  if coalesce(trim(p_nome), '') = '' then raise exception 'Dê um nome ao subcanal.' using errcode = '22023'; end if;
  if exists (select 1 from chat.canais where pai_id = p_pai and lower(nome) = lower(trim(p_nome))) then
    raise exception 'Já existe um subcanal com esse nome.' using errcode = '23505';
  end if;
  insert into chat.canais (tipo, pai_id, nome, descricao, criado_por)
  values (v_pai.tipo, p_pai, trim(p_nome), nullif(trim(p_descricao), ''), v_eu) returning id into v_id;
  return v_id;
end $$;

-- Conversa com uma pessoa (reaproveita a que já existe) ou com várias (grupo novo).
create function chat.abrir_conversa(p_pessoas uuid[], p_nome text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); v_outros uuid[]; v_id uuid;
begin
  select coalesce(array_agg(distinct x), '{}') into v_outros from unnest(p_pessoas) x where x <> v_eu;
  if cardinality(v_outros) = 0 then raise exception 'Escolha com quem conversar.' using errcode = '22023'; end if;
  perform chat._habilitadas(v_outros);
  if cardinality(v_outros) = 1 then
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
  else
    insert into chat.canais (tipo, nome, criado_por)
    values ('grupo', nullif(trim(p_nome), ''), v_eu) returning id into v_id;
  end if;
  insert into chat.membros (canal_id, pessoa_id, origem)
  select v_id, x, 'conversa' from unnest(array_append(v_outros, v_eu)) x;
  return v_id;
end $$;

-- Convidar: no canal, o administrador; no grupo, qualquer membro. Conversa individual não recebe
-- convidado (vira outra conversa) e subcanal herda os membros do canal.
create function chat.convidar(p_canal uuid, p_pessoas uuid[])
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
  if c.arquivado_em is not null then raise exception 'Canal arquivado.' using errcode = '22023'; end if;
  perform chat._habilitadas(p_pessoas);
  insert into chat.membros (canal_id, pessoa_id, origem)
  select p_canal, x, 'convite' from unnest(p_pessoas) x on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- O administrador tira alguém; qualquer um sai sozinho. O último administrador não sai deixando
-- membros sem administrador (passa antes a administração).
create function chat.remover(p_canal uuid, p_pessoa uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal);
begin
  if c.pai_id is not null then raise exception 'Saia ou tire do canal: o subcanal tem os mesmos membros.' using errcode = '22023'; end if;
  if c.tipo = 'individual' then raise exception 'Não dá para sair de uma conversa individual.' using errcode = '22023'; end if;
  if chat._papel(p_canal, p_pessoa) is null then return; end if;
  if p_pessoa <> v_eu and (c.tipo = 'grupo' or chat._papel(p_canal, v_eu) is distinct from 'admin') then
    raise exception 'Só o administrador tira alguém do canal.' using errcode = '42501';
  end if;
  if c.tipo in ('canal', 'sistema') and chat._papel(p_canal, p_pessoa) = 'admin'
     and not exists (select 1 from chat.membros where canal_id = p_canal and papel = 'admin' and pessoa_id <> p_pessoa)
     and exists (select 1 from chat.membros where canal_id = p_canal and pessoa_id <> p_pessoa) then
    raise exception 'Passe a administração a outra pessoa antes de sair.' using errcode = '22023';
  end if;
  delete from chat.membros where canal_id = p_canal and pessoa_id = p_pessoa;
end $$;

create function chat.definir_papel(p_canal uuid, p_pessoa uuid, p_papel text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal);
begin
  if c.pai_id is not null or c.tipo not in ('canal', 'sistema') then
    raise exception 'Só canal tem administrador.' using errcode = '22023';
  end if;
  if chat._papel(p_canal, v_eu) is distinct from 'admin' then
    raise exception 'Só o administrador muda isso.' using errcode = '42501';
  end if;
  if p_papel = 'membro' and not exists (
       select 1 from chat.membros where canal_id = p_canal and papel = 'admin' and pessoa_id <> p_pessoa) then
    raise exception 'O canal precisa de pelo menos um administrador.' using errcode = '22023';
  end if;
  update chat.membros set papel = p_papel where canal_id = p_canal and pessoa_id = p_pessoa;
  if not found then raise exception 'Essa pessoa não está no canal.' using errcode = '22023'; end if;
end $$;

-- Nome e descrição: administrador no canal, qualquer membro no grupo.
create function chat.renomear(p_canal uuid, p_nome text, p_descricao text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal);
  v_ref uuid := coalesce(c.pai_id, c.id);
begin
  if chat._papel(p_canal, v_eu) is null then raise exception 'Você não está nesta conversa.' using errcode = '42501'; end if;
  if c.tipo = 'individual' then raise exception 'Conversa individual não tem nome.' using errcode = '22023'; end if;
  if c.tipo in ('canal', 'sistema') and chat._papel(v_ref, v_eu) <> 'admin' then
    raise exception 'Só o administrador muda o nome.' using errcode = '42501';
  end if;
  if c.tipo = 'sistema' and c.pai_id is null then
    raise exception 'O nome do canal de sistema vem do sistema.' using errcode = '22023';
  end if;
  if c.tipo <> 'grupo' and coalesce(trim(p_nome), '') = '' then raise exception 'O nome não pode ficar em branco.' using errcode = '22023'; end if;
  update chat.canais set nome = nullif(trim(p_nome), ''), descricao = nullif(trim(p_descricao), '') where id = p_canal;
end $$;

-- Arquivar: some da barra de todos, continua legível e não recebe mensagem. Desarquivar volta.
-- Arquivar o canal arquiva os subcanais.
create function chat.arquivar(p_canal uuid, p_sim boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal);
begin
  if c.tipo not in ('canal', 'sistema') then raise exception 'Só canal se arquiva.' using errcode = '22023'; end if;
  if chat._papel(coalesce(c.pai_id, c.id), v_eu) is distinct from 'admin' then
    raise exception 'Só o administrador arquiva.' using errcode = '42501';
  end if;
  update chat.canais set arquivado_em = case when p_sim then now() end,
                         arquivado_por = case when p_sim then v_eu end
   where id = p_canal or (c.pai_id is null and pai_id = p_canal);
end $$;

-- Seguir (pôr na barra) ou deixar de seguir.
create function chat.seguir(p_canal uuid, p_sim boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal);
begin
  update chat.membros set na_barra = p_sim where canal_id = coalesce(c.pai_id, c.id) and pessoa_id = v_eu;
  if not found then raise exception 'Você não está nesta conversa.' using errcode = '42501'; end if;
end $$;

create function chat.definir_avisos(p_canal uuid, p_avisos text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu();
begin
  update chat.membros set avisos = p_avisos where canal_id = p_canal and pessoa_id = v_eu;
  if not found then raise exception 'Você não está nesta conversa.' using errcode = '42501'; end if;
end $$;

create function chat.marcar_lido(p_canal uuid, p_ate bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu();
begin
  update chat.membros set lido_ate = greatest(lido_ate, p_ate) where canal_id = p_canal and pessoa_id = v_eu;
end $$;

-- ---------------------------------------------------------------- mensagens

-- Guarda as menções que valem: só quem está na conversa, sem o autor.
create function chat._mencionar(p_msg bigint, p_canal uuid, p_autor uuid, p_mencoes uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into chat.mencoes (mensagem_id, pessoa_id)
  select distinct p_msg, x from unnest(coalesce(p_mencoes, '{}')) x
   where x <> p_autor and exists (select 1 from chat.membros m where m.canal_id = p_canal and m.pessoa_id = x)
  on conflict do nothing;
  -- quem foi marcado passa a ver o canal na barra
  update chat.membros m set na_barra = true
    from chat.canais c
   where c.id = p_canal and m.canal_id = coalesce(c.pai_id, c.id)
     and m.pessoa_id in (select pessoa_id from chat.mencoes where mensagem_id = p_msg);
end $$;

create function chat.enviar(p_canal uuid, p_texto text, p_mencoes uuid[] default '{}',
                            p_resposta_a bigint default null, p_fio bigint default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); c chat.canais := chat._canal(p_canal); v_id bigint;
begin
  if chat._papel(p_canal, v_eu) is null then raise exception 'Você não está nesta conversa.' using errcode = '42501'; end if;
  if c.arquivado_em is not null then raise exception 'Canal arquivado: não recebe mensagens.' using errcode = '22023'; end if;
  if coalesce(trim(p_texto), '') = '' then raise exception 'Mensagem vazia.' using errcode = '22023'; end if;
  if p_resposta_a is not null and not exists (select 1 from chat.mensagens where id = p_resposta_a and canal_id = p_canal) then
    raise exception 'A mensagem respondida não é desta conversa.' using errcode = '22023';
  end if;
  if p_fio is not null and not exists (select 1 from chat.mensagens where id = p_fio and canal_id = p_canal and fio_id is null) then
    raise exception 'O fio não é desta conversa.' using errcode = '22023';
  end if;
  insert into chat.mensagens (canal_id, autor_id, texto, resposta_a, fio_id)
  values (p_canal, v_eu, p_texto, p_resposta_a, p_fio) returning id into v_id;
  perform chat._mencionar(v_id, p_canal, v_eu, p_mencoes);
  update chat.canais set ultima_em = now() where id in (p_canal, c.pai_id);
  -- quem escreve passa a ver o canal na barra e leu até aqui
  update chat.membros set na_barra = true where canal_id = coalesce(c.pai_id, c.id) and pessoa_id = v_eu;
  update chat.membros set lido_ate = greatest(lido_ate, v_id) where canal_id = p_canal and pessoa_id = v_eu;
  return v_id;
end $$;

-- Só o autor edita, e o texto anterior fica guardado. Menções novas avisam; as antigas ficam.
create function chat.editar(p_mensagem bigint, p_texto text, p_mencoes uuid[] default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); m chat.mensagens;
begin
  select * into m from chat.mensagens where id = p_mensagem;
  if m.id is null or not chat.membro(m.canal_id) then raise exception 'Mensagem não encontrada.' using errcode = 'P0002'; end if;
  if m.autor_id <> v_eu then raise exception 'Só quem escreveu edita.' using errcode = '42501'; end if;
  if m.apagado_em is not null then raise exception 'Mensagem apagada não se edita.' using errcode = '22023'; end if;
  if coalesce(trim(p_texto), '') = '' then raise exception 'Mensagem vazia: para tirar, apague.' using errcode = '22023'; end if;
  if p_texto = m.texto then return; end if;
  insert into chat.versoes (mensagem_id, texto, motivo) values (m.id, m.texto, 'editou');
  update chat.mensagens set texto = p_texto, editado_em = clock_timestamp() where id = m.id;
  perform chat._mencionar(m.id, m.canal_id, v_eu, p_mencoes);
end $$;

-- Só o autor apaga. Fica "Mensagem apagada"; o texto vai para versoes.
create function chat.apagar(p_mensagem bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := chat._eu(); m chat.mensagens;
begin
  select * into m from chat.mensagens where id = p_mensagem;
  if m.id is null or not chat.membro(m.canal_id) then raise exception 'Mensagem não encontrada.' using errcode = 'P0002'; end if;
  if m.autor_id <> v_eu then raise exception 'Só quem escreveu apaga.' using errcode = '42501'; end if;
  if m.apagado_em is not null then return; end if;
  insert into chat.versoes (mensagem_id, texto, motivo) values (m.id, m.texto, 'apagou');
  update chat.mensagens set texto = null, apagado_em = clock_timestamp(), apagado_por = v_eu where id = m.id;
end $$;

-- ---------------------------------------------------------------- leitura

-- Barra lateral de quem está logado: canais, subcanais e conversas, com nome a mostrar, não lidas
-- (sem contar as respostas em fio) e a última mensagem. Canal de sistema só com na_barra.
create function chat.minhas_conversas()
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
           where x.canal_id = c.id and x.fio_id is null and x.id > m.lido_ate and x.autor_id <> m.pessoa_id and x.apagado_em is null),
         (select count(*)::int from chat.mencoes mc join chat.mensagens x on x.id = mc.mensagem_id
           where x.canal_id = c.id and mc.pessoa_id = m.pessoa_id and x.id > m.lido_ate and x.apagado_em is null),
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

-- Quem pode entrar numa conversa: pessoas ativas e habilitadas no chat (para escolher e convidar).
create function chat.pessoas_do_chat()
returns table (id uuid, nome text, email text, foto_url text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.nome, p.email, p.foto_url
    from pessoas.pessoas p join pessoas.habilitacoes h on h.pessoa_id = p.id and h.sistema = 'chat'
   where p.ativo and exists (select 1 from pessoas.pessoas e join pessoas.habilitacoes he on he.pessoa_id = e.id and he.sistema = 'chat'
                              where e.usuario_id = auth.uid() and e.ativo)
   order by coalesce(p.nome, p.email)
$$;

-- Mensagens com autor e o número de respostas do fio (RLS: só membros).
create view chat.v_mensagens with (security_invoker = true) as
  select x.id, x.canal_id, x.autor_id, p.nome as autor_nome, p.email as autor_email, p.foto_url as autor_foto,
         x.texto, x.resposta_a, x.fio_id, x.criado_em, x.editado_em, x.apagado_em,
         (select count(*)::int from chat.mensagens f where f.fio_id = x.id) as respostas,
         (select max(f.criado_em) from chat.mensagens f where f.fio_id = x.id) as ultima_resposta_em,
         coalesce((select array_agg(mc.pessoa_id) from chat.mencoes mc where mc.mensagem_id = x.id), '{}') as mencoes
    from chat.mensagens x join pessoas.pessoas p on p.id = x.autor_id;

-- ---------------------------------------------------------------- permissões

alter table chat.canais    enable row level security;
alter table chat.membros   enable row level security;
alter table chat.mensagens enable row level security;
alter table chat.versoes   enable row level security;
alter table chat.mencoes   enable row level security;

create policy ler on chat.canais    for select to authenticated using (chat.membro(id));
create policy ler on chat.membros   for select to authenticated using (chat.membro(canal_id));
create policy ler on chat.mensagens for select to authenticated using (chat.membro(canal_id));
create policy ler on chat.mencoes   for select to authenticated
  using (exists (select 1 from chat.mensagens x where x.id = mensagem_id and chat.membro(x.canal_id)));
create policy ler on chat.versoes   for select to authenticated
  using (exists (select 1 from chat.mensagens x join pessoas.pessoas p on p.id = x.autor_id
                  where x.id = mensagem_id and p.usuario_id = auth.uid()));

revoke all on all tables in schema chat from public, anon, authenticated;
grant usage on schema chat to authenticated;
grant select on chat.canais, chat.membros, chat.mensagens, chat.versoes, chat.mencoes, chat.v_mensagens to authenticated;

revoke all on all functions in schema chat from public, anon, authenticated;
grant execute on function
  chat.membro(uuid), chat.criar_canal(text, text, uuid[]), chat.criar_subcanal(uuid, text, text),
  chat.abrir_conversa(uuid[], text), chat.convidar(uuid, uuid[]), chat.remover(uuid, uuid),
  chat.definir_papel(uuid, uuid, text), chat.renomear(uuid, text, text), chat.arquivar(uuid, boolean),
  chat.seguir(uuid, boolean), chat.definir_avisos(uuid, text), chat.marcar_lido(uuid, bigint),
  chat.enviar(uuid, text, uuid[], bigint, bigint), chat.editar(bigint, text, uuid[]), chat.apagar(bigint),
  chat.minhas_conversas(), chat.pessoas_do_chat()
to authenticated;

-- Tempo real: mensagens, membros e canais anunciados pelo Realtime, que respeita a RLS.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table chat.mensagens, chat.membros, chat.canais;
  end if;
end $$;
