-- Lista do Google Workspace no cadastro central (pedido do Moises, 2/dez/2026): nome e foto de
-- todos os e-mails da BKM, inclusive de quem ainda não entrou. O serviço chat-diretorio do Cloud
-- Run (services/diretorio) lê a Directory API com a conta de serviço dele e chama esta função com o
-- login de quem pediu, que precisa ser administrador do cadastro.
--   p_usuarios: [{ "email", "nome", "foto", "suspenso" }]
-- Pessoa nova entra com origem 'workspace' e sem nenhum sistema. Nome e foto do Google substituem
-- os anteriores (vazio não apaga). Conta suspensa no Google fica inativa aqui; nunca reativa sozinha.
create function pessoas.sincronizar_diretorio(p_usuarios jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_eu uuid := pessoas.eu();
  u jsonb; v_email text; v_nome text; v_foto text; v_susp boolean;
  v_id uuid; v_ativo boolean; v_novo boolean;
  n_novas int := 0; n_atual int := 0; n_desat int := 0; n_fora int := 0;
begin
  if not pessoas.eh_administrador() then
    raise exception 'Só o administrador do cadastro muda isso.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_usuarios) is distinct from 'array' then
    raise exception 'Lista inválida.' using errcode = '22023';
  end if;
  for u in select * from jsonb_array_elements(p_usuarios) loop
    v_email := lower(trim(u->>'email'));
    v_nome  := nullif(trim(u->>'nome'), '');
    v_foto  := nullif(u->>'foto', '');
    v_susp  := coalesce((u->>'suspenso')::boolean, false);
    if v_email is null or not exists (select 1 from pessoas.dominios d where v_email like '%@' || d.dominio) then
      n_fora := n_fora + 1; continue;
    end if;
    if v_foto is not null and v_foto !~ '^(https://|data:image/(jpeg|png|gif|webp);base64,)' then
      v_foto := null;
    end if;
    select id, ativo into v_id, v_ativo from pessoas.pessoas where email = v_email;
    v_novo := v_id is null;
    if v_novo then
      if v_susp then continue; end if;
      insert into pessoas.pessoas (email, nome, foto_url, origem) values (v_email, v_nome, v_foto, 'workspace')
      returning id into v_id;
      insert into pessoas.historico (pessoa_id, acao, por) values (v_id, 'criou', v_eu);
      n_novas := n_novas + 1;
    else
      update pessoas.pessoas set nome = coalesce(v_nome, nome), foto_url = coalesce(v_foto, foto_url)
       where id = v_id and (nome is distinct from coalesce(v_nome, nome) or foto_url is distinct from coalesce(v_foto, foto_url));
      if found then n_atual := n_atual + 1; end if;
      if v_susp and v_ativo then
        update pessoas.pessoas set ativo = false where id = v_id;
        insert into pessoas.historico (pessoa_id, acao, por) values (v_id, 'desativou', v_eu);
        n_desat := n_desat + 1;
      end if;
    end if;
  end loop;
  return jsonb_build_object('novas', n_novas, 'atualizadas', n_atual, 'desativadas', n_desat, 'fora_do_dominio', n_fora);
end $$;

revoke all on function pessoas.sincronizar_diretorio(jsonb) from public, anon, authenticated;
grant execute on function pessoas.sincronizar_diretorio(jsonb) to authenticated;
