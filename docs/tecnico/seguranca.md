# Segurança

- Login só pelo Google do Workspace. `pessoas.entrar()` recusa e-mail fora de `pessoas.dominios` (hoje só `bkm.com.br`); o botão também pede ao Google só contas do domínio (`hd`).
- No desenvolvimento o login é dividido com o ERP de teste (mesmo projeto `bkm_dev`): uma conta criada por um aparece no outro. O chat só dá acesso a quem está em `pessoas.habilitacoes` com `chat`.
- Esquema `pessoas`: RLS em todas as tabelas. Quem está no cadastro e ativo lê a lista de pessoas e de sistemas (diretório da empresa); habilitações e histórico, só a própria pessoa ou o administrador. Nenhuma escrita direta: só pelas funções `pessoas.entrar`, `habilitar` e `incluir`, todas `security definer` com `search_path` vazio, executáveis só por `authenticated` (revogadas de `public` e `anon`).
- Caddy: `X-Content-Type-Options`, `Referrer-Policy` e `X-Frame-Options SAMEORIGIN`. A chave do Supabase na página é a publicável.
- Conversa individual: só quem está nela lê, sem tela de acesso para a diretoria (regra para a fase 1).
- Cada sistema ligado terá a própria chave de API, guardada só como hash; nunca no repositório.
