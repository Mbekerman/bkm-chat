-- Cadastro central de pessoas (decisão do Moises, 2/dez/2026): todos os e-mails da BKM e em
-- quais sistemas cada pessoa está habilitada (Chat, Terrenos, ERP...). Esquema próprio, separado
-- do chat. Hoje a pessoa entra aqui no primeiro login; a leitura da lista do Google Workspace
-- (Directory API) vem num PR seguinte e grava com origem = 'workspace'.

create schema if not exists pessoas;

create table pessoas.dominios (
  dominio text primary key check (dominio = lower(dominio))
);
insert into pessoas.dominios values ('bkm.com.br');

create table pessoas.sistemas (
  codigo   text primary key,
  nome     text not null,
  ordem    int  not null default 0,
  criado_em timestamptz not null default now()
);
insert into pessoas.sistemas (codigo, nome, ordem) values
  ('chat', 'BKM Chat', 1),
  ('terrenos', 'BKM Terrenos', 2),
  ('erp', 'ERP', 3);

create table pessoas.pessoas (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique check (email = lower(email) and email like '%@%'),
  nome          text,
  foto_url      text,
  -- o login do Supabase, preenchido no primeiro acesso (pessoas.entrar)
  usuario_id    uuid unique references auth.users(id) on delete set null,
  -- administra o cadastro (TI): vê todos e habilita ou desabilita em cada sistema
  administrador boolean not null default false,
  ativo         boolean not null default true,
  origem        text not null default 'login' check (origem in ('login', 'workspace', 'manual')),
  criado_em     timestamptz not null default now(),
  ultimo_acesso timestamptz
);

create table pessoas.habilitacoes (
  pessoa_id      uuid not null references pessoas.pessoas(id) on delete cascade,
  sistema        text not null references pessoas.sistemas(codigo),
  habilitado_por uuid references pessoas.pessoas(id),
  desde          timestamptz not null default now(),
  primary key (pessoa_id, sistema)
);

-- Histórico de quem habilitou ou tirou quem de qual sistema.
create table pessoas.historico (
  id        bigint generated always as identity primary key,
  pessoa_id uuid not null references pessoas.pessoas(id) on delete cascade,
  sistema   text references pessoas.sistemas(codigo),
  acao      text not null check (acao in ('habilitou', 'desabilitou', 'criou', 'ativou', 'desativou', 'administrador', 'tirou_administrador')),
  por       uuid references pessoas.pessoas(id),
  em        timestamptz not null default clock_timestamp()
);

-- Primeiros administradores e habilitados no chat (diretores da BKM).
insert into pessoas.pessoas (email, nome, administrador, origem) values
  ('moises@bkm.com.br', 'Moises Bekerman', true, 'manual'),
  ('rafael.gava@bkm.com.br', 'Rafael Gava', true, 'manual');
insert into pessoas.habilitacoes (pessoa_id, sistema)
  select id, 'chat' from pessoas.pessoas;

-- ---------------------------------------------------------------- funções

-- A pessoa de quem está logado (ativa), ou nulo.
create function pessoas.eu() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from pessoas.pessoas p where p.usuario_id = auth.uid() and p.ativo
$$;

create function pessoas.eh_administrador() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.administrador from pessoas.pessoas p
                   where p.usuario_id = auth.uid() and p.ativo), false)
$$;

-- Quem está logado está habilitado no sistema?
create function pessoas.habilitado(p_sistema text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from pessoas.habilitacoes h join pessoas.pessoas p on p.id = h.pessoa_id
    where p.usuario_id = auth.uid() and p.ativo and h.sistema = p_sistema)
$$;

-- Chamada logo depois do login: liga o login à pessoa pelo e-mail (criando a pessoa no primeiro
-- acesso), recusa e-mail de fora dos domínios da BKM e devolve quem é e onde está habilitada.
create function pessoas.entrar() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_meta  jsonb;
  v_id    uuid;
  v_novo  boolean;
begin
  if v_uid is null then
    raise exception 'Faça login primeiro.' using errcode = '28000';
  end if;
  select lower(u.email), coalesce(u.raw_user_meta_data, '{}'::jsonb) into v_email, v_meta
    from auth.users u where u.id = v_uid;
  if v_email is null or not exists (
       select 1 from pessoas.dominios d where v_email like '%@' || d.dominio) then
    raise exception 'Só e-mails da BKM entram.' using errcode = '42501';
  end if;

  insert into pessoas.pessoas (email, nome, foto_url, usuario_id, origem)
  values (v_email, v_meta->>'full_name', v_meta->>'avatar_url', v_uid, 'login')
  on conflict (email) do update set
    usuario_id = excluded.usuario_id,
    nome       = coalesce(pessoas.pessoas.nome, excluded.nome),
    foto_url   = coalesce(excluded.foto_url, pessoas.pessoas.foto_url)
  returning id, (xmax = 0) into v_id, v_novo;

  if v_novo then
    insert into pessoas.historico (pessoa_id, acao, por) values (v_id, 'criou', v_id);
  end if;

  update pessoas.pessoas set ultimo_acesso = now() where id = v_id;

  return (
    select jsonb_build_object(
      'id', p.id, 'email', p.email, 'nome', p.nome, 'foto_url', p.foto_url,
      'administrador', p.administrador, 'ativo', p.ativo,
      'sistemas', coalesce((select jsonb_agg(h.sistema order by h.sistema)
                            from pessoas.habilitacoes h where h.pessoa_id = p.id), '[]'::jsonb))
    from pessoas.pessoas p where p.id = v_id);
end $$;

-- Administrador habilita ou tira a pessoa de um sistema.
create function pessoas.habilitar(p_pessoa uuid, p_sistema text, p_sim boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := pessoas.eu();
begin
  if not pessoas.eh_administrador() then
    raise exception 'Só o administrador do cadastro muda isso.' using errcode = '42501';
  end if;
  if not exists (select 1 from pessoas.sistemas where codigo = p_sistema) then
    raise exception 'Sistema desconhecido: %', p_sistema;
  end if;
  if p_sim then
    insert into pessoas.habilitacoes (pessoa_id, sistema, habilitado_por)
    values (p_pessoa, p_sistema, v_eu) on conflict do nothing;
    if found then
      insert into pessoas.historico (pessoa_id, sistema, acao, por) values (p_pessoa, p_sistema, 'habilitou', v_eu);
    end if;
  else
    delete from pessoas.habilitacoes where pessoa_id = p_pessoa and sistema = p_sistema;
    if found then
      insert into pessoas.historico (pessoa_id, sistema, acao, por) values (p_pessoa, p_sistema, 'desabilitou', v_eu);
    end if;
  end if;
end $$;

-- Administrador inclui uma pessoa pelo e-mail antes do primeiro login.
create function pessoas.incluir(p_email text, p_nome text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(trim(p_email)); v_id uuid;
begin
  if not pessoas.eh_administrador() then
    raise exception 'Só o administrador do cadastro muda isso.' using errcode = '42501';
  end if;
  if not exists (select 1 from pessoas.dominios d where v_email like '%@' || d.dominio) then
    raise exception 'Só e-mails da BKM.' using errcode = '22023';
  end if;
  insert into pessoas.pessoas (email, nome, origem) values (v_email, nullif(trim(p_nome), ''), 'manual')
  on conflict (email) do nothing returning id into v_id;
  if v_id is null then
    raise exception 'Este e-mail já está no cadastro.' using errcode = '23505';
  end if;
  insert into pessoas.historico (pessoa_id, acao, por) values (v_id, 'criou', pessoas.eu());
  return v_id;
end $$;

-- ---------------------------------------------------------------- permissões

alter table pessoas.dominios     enable row level security;
alter table pessoas.sistemas     enable row level security;
alter table pessoas.pessoas      enable row level security;
alter table pessoas.habilitacoes enable row level security;
alter table pessoas.historico    enable row level security;

-- Quem está no cadastro e ativo vê a lista de pessoas e de sistemas (é o diretório da empresa).
create policy ler on pessoas.sistemas for select to authenticated using (pessoas.eu() is not null);
create policy ler on pessoas.pessoas  for select to authenticated using (pessoas.eu() is not null);
-- Habilitações e histórico: a própria pessoa ou o administrador.
create policy ler on pessoas.habilitacoes for select to authenticated
  using (pessoa_id = pessoas.eu() or pessoas.eh_administrador());
create policy ler on pessoas.historico for select to authenticated
  using (pessoa_id = pessoas.eu() or pessoas.eh_administrador());

revoke all on all tables in schema pessoas from public, anon, authenticated;
grant usage on schema pessoas to authenticated;
grant select on pessoas.sistemas, pessoas.pessoas, pessoas.habilitacoes, pessoas.historico to authenticated;

revoke all on all functions in schema pessoas from public, anon;
grant execute on function pessoas.eu(), pessoas.eh_administrador(), pessoas.habilitado(text),
  pessoas.entrar(), pessoas.habilitar(uuid, text, boolean), pessoas.incluir(text, text) to authenticated;
