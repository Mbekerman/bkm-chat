# Banco

## Onde

| Ambiente | Projeto Supabase | Observação |
| --- | --- | --- |
| Desenvolvimento | `bkm_dev` (ref `zwxvmotxnjvnoigroqds`) | Dividido com o ERP de desenvolvimento. O chat só usa os esquemas `pessoas` e `chat`. Login dividido com o ERP de teste. |
| Produção | a criar | Projeto próprio do chat. |

Os esquemas `pessoas` e `chat` precisam estar em **Settings → API → Exposed schemas**.

## Esquema `pessoas` (cadastro central)

| Tabela | O quê |
| --- | --- |
| `dominios` | Domínios de e-mail que entram (`bkm.com.br`) |
| `sistemas` | Sistemas da BKM: `chat`, `terrenos`, `erp` |
| `pessoas` | Uma linha por e-mail. `usuario_id` liga ao login; `administrador` gerencia o cadastro; `origem` diz se veio do login, do Workspace ou foi incluída à mão |
| `habilitacoes` | Em quais sistemas cada pessoa está habilitada |
| `historico` | Quem criou, habilitou ou desabilitou quem, e quando |

Funções (todas `security definer`, só para `authenticated`):

| Função | O quê |
| --- | --- |
| `pessoas.entrar()` | Chamada logo depois do login: liga o login à pessoa pelo e-mail, cria a pessoa no primeiro acesso, recusa e-mail de fora da BKM e devolve quem é e os sistemas dela |
| `pessoas.eu()`, `pessoas.eh_administrador()`, `pessoas.habilitado(sistema)` | Quem está logado, se é administrador e se está habilitado no sistema |
| `pessoas.habilitar(pessoa, sistema, sim)` | Só administrador; grava no histórico |
| `pessoas.incluir(email, nome)` | Só administrador; inclui pessoa da BKM antes do primeiro login |

Semeados como administradores e habilitados no chat: moises@ e rafael.gava@.

A leitura da lista do Google Workspace (Directory API) entra num PR seguinte.

## Testes

`bash supabase/tests/run.sh` sobe um Postgres 16 temporário, cria o mínimo do Supabase (`supabase/tests/base_supabase.sql`: papéis, `auth.users`, `auth.uid()`), aplica as migrations e roda `supabase/tests/[0-9]*.sql`. Precisa rodar como usuário sem privilégio de root (o CI usa `sudo -u postgres`).
