-- Localização: mensagem só com a posição, prévia "Localização", valores fora do mundo recusados. u1 Moises.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false), set_config('role', 'authenticated', false);
create temp table z (k text primary key, v text);
insert into z select 'c', chat.criar_canal('Canal da localização');
insert into z select 'm', chat.enviar((select v::uuid from z where k = 'c'), null, '{}', null, null, '[]',
  '{"lat": -23.5505199, "lng": -46.6333094, "precisao": 18.7}'::jsonb);
do $$
declare l jsonb;
begin
  select local into l from chat.v_mensagens where id = (select v::bigint from z where k = 'm');
  if (l->>'lat')::numeric <> -23.55052 or (l->>'lng')::numeric <> -46.633309 or (l->>'precisao')::int <> 19 then
    raise exception 'local gravado errado: %', l;
  end if;
  if (select ultima_texto from chat.minhas_conversas() where id = (select v::uuid from z where k = 'c')) <> 'Localização' then
    raise exception 'prévia da localização';
  end if;
  begin
    perform chat.enviar((select v::uuid from z where k = 'c'), null, '{}', null, null, '[]', '{"lat": 123, "lng": 0}'::jsonb);
    raise exception 'aceitou latitude 123';
  exception when sqlstate '22023' then null; end;
  begin
    perform chat.enviar((select v::uuid from z where k = 'c'), null, '{}', null, null, '[]', '{"lat": "x"}'::jsonb);
    raise exception 'aceitou localização sem número';
  exception when sqlstate '22023' then null; end;
  -- com texto, a prévia é o texto
  perform chat.enviar((select v::uuid from z where k = 'c'), 'Estou aqui', '{}', null, null, '[]', '{"lat": -23.5, "lng": -46.6}'::jsonb);
  if (select ultima_texto from chat.minhas_conversas() where id = (select v::uuid from z where k = 'c')) <> 'Estou aqui' then
    raise exception 'prévia com texto';
  end if;
end $$;
-- apagada, a posição some da vista
select chat.apagar((select v::bigint from z where k = 'm'));
do $$ begin
  if (select local from chat.v_mensagens where id = (select v::bigint from z where k = 'm')) is not null then raise exception 'local de apagada'; end if;
end $$;
reset role;
