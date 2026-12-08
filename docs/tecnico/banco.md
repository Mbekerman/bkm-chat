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
| `pessoas.sincronizar_diretorio(usuarios)` | Só administrador; recebe a lista do Google Workspace (e-mail, nome, foto, suspenso) do serviço `chat-diretorio`: cria quem falta com `origem = 'workspace'` e sem sistema, troca nome e foto (vazio não apaga; foto só `https://` ou `data:image/...;base64`), desativa quem está suspenso no Google (nunca reativa) e ignora e-mail de fora dos domínios |

Semeados como administradores e habilitados no chat: moises@ e rafael.gava@.

A lista do Google Workspace (Directory API) é lida pelo serviço `services/diretorio` (ver o README dele) e gravada por `pessoas.sincronizar_diretorio`.

## Esquema `chat` (conversas)

Migration `20261202000200_chat.sql`. Toda escrita passa por funções `security definer`; o front só lê (RLS: só quem está na conversa).

| Tabela | O quê |
| --- | --- |
| `canais` | Toda conversa. `tipo`: `canal` (criado por pessoa), `sistema` (de um objeto de outro sistema: `sistema`, `objeto_tipo`, `objeto_id`, um canal por objeto), `individual` (duas pessoas) e `grupo`. `pai_id` faz o subcanal (só de `canal` ou `sistema`, um nível só, que herda tipo e objeto). `arquivado_em`, `ultima_em` |
| `membros` | Quem está em cada conversa, com `papel` (`admin` ou `membro`), `na_barra` (canal de sistema só aparece depois de escrever, ser marcado ou Seguir), `lido_ate` (não lidas) e `avisos` (`tudo`, `mencoes`, `nada`). O subcanal tem as mesmas linhas do canal de cima, mantidas por gatilho |
| `mensagens` | `texto` (nulo depois de apagada), `resposta_a` (citação), `fio_id` (resposta em fio), `editado_em`, `apagado_em` |
| `versoes` | Texto anterior de cada edição e o texto apagado; só o autor lê |
| `mencoes` | Quem foi marcado em cada mensagem (só membros da conversa) |
| `fios_lidos` | Marca de lido de cada pessoa em cada thread (`fio_id`, `lido_ate`), separada da da conversa; sem acesso direto, só pelas funções |

| Função | O quê |
| --- | --- |
| `chat.criar_canal(nome, descricao, pessoas)` | Quem cria vira admin |
| `chat.criar_subcanal(canal, nome, descricao)` | Qualquer membro; nome único no canal |
| `chat.abrir_conversa(pessoas, nome)` | Uma pessoa sem nome: reaproveita a conversa individual; várias, ou uma com nome (Novo grupo): grupo novo, com quem cria como admin |
| `chat.convidar(canal, pessoas)` | Admin no canal; no grupo, qualquer membro (só o admin com `so_admin_convida`); nunca na individual nem no subcanal (convida-se no canal) |
| `chat.remover(canal, pessoa)` | Sair (qualquer um) ou tirar (admin, no canal e no grupo). No canal o último admin passa a administração antes; no grupo, quem entrou primeiro vira admin sozinho |
| `chat.pode_editar(canal)` | Quem está logado muda nome, descrição e foto: admin no canal e no subcanal; no grupo, todos, ou só o admin com `so_admin_edita` |
| `chat.definir_foto(canal, caminho)` | Foto do canal ou grupo (não subcanal nem individual): o arquivo já enviado ao bucket privado `chat-fotos` (5 MB, JPEG/PNG/WebP) pela própria pessoa, na pasta da conversa; nulo tira. A antiga fica guardada. Bucket: envia quem `pode_editar` (`chat.pode_enviar_foto`), lê quem está na conversa (`chat.pode_ler_foto`) |
| `chat.definir_permissoes(canal, edita, convida, envia)` | Só o admin; `so_admin_edita` e `so_admin_convida` só no grupo, `so_admin_envia` no grupo e no canal (nulo não muda). O gatilho `t_so_admin_envia` recusa mensagem de quem não é admin quando `so_admin_envia` está ligado no canal de cima, também em thread e subcanal |
| `chat.conteudo(canal, tipo, antes, limite)` e `chat.conteudo_contagem(canal)` | Página da conversa: `midias` (imagens que o navegador mostra), `arquivos` (o resto) ou `links` (tirados do texto), da conversa e, no canal de cima, dos subcanais; nunca de mensagem apagada; paginado por `antes` (id da mensagem), até 200. A contagem traz também as favoritas da pessoa |
| `chat.definir_papel` (admin, no canal e no grupo), `chat.renomear` (quem `pode_editar`), `chat.arquivar`, `chat.seguir`, `chat.definir_avisos`, `chat.marcar_lido` | Administração e preferências |
| `chat.enviar(canal, texto, mencoes, resposta_a, fio, anexos)` | Membro, canal não arquivado; descarta @ de quem não está na conversa. `anexos` (jsonb, até 10): cada caminho precisa já estar no bucket `chat-anexos`, enviado pela própria pessoa, na pasta da conversa e sem outra mensagem; com anexo o texto é opcional |
| `anexos` (tabela) | Arquivos de cada mensagem: `caminho` no bucket (`{canal}/{uuid}_{nome}`), nome original, tipo e tamanho (do Storage), largura e altura das imagens. Lê quem está na conversa, salvo mensagem apagada. `v_mensagens.anexos` traz a lista |
| Bucket `chat-anexos` | Privado, 25 MB por arquivo. Enviar: `chat.pode_enviar_anexo` (pasta = conversa em que a pessoa está, não arquivada). Ler: `chat.pode_ler_anexo` (quem enviou, ou quem está na conversa com a mensagem não apagada). O front pede endereço assinado de 1 hora. Nada é apagado de verdade |
| Áudio | É um anexo comum (tipo `audio/*`) no `chat-anexos`; a prévia de `minhas_conversas` diz "Áudio" (migration `20261202000900_audio.sql`) |
| Encaminhar | `chat.encaminhar(p_mensagens bigint[], p_canais uuid[])`: só mensagens que a pessoa lê e não apagadas, para conversas onde ela está e que não estão arquivadas (até 50 mensagens e 20 conversas); a cópia leva texto, localização e anexos, sem @, citação nem fio, com `encaminhada_de` e `autor_original_id` (o primeiro autor, que passa de cópia em cópia). `v_mensagens.encaminhada` = primeiro autor diferente do autor da cópia. O mesmo arquivo do Storage serve a várias mensagens (`anexos.caminho` sem unicidade). Encaminhada de outra pessoa não se edita (trigger `t_encaminhada_sem_edicao`). Migration `20261202001100_encaminhar.sql` |
| Localização | `chat.mensagens.local` = `{lat, lng, precisao}` (precisão em metros), enviada por `chat.enviar(..., p_local)`; lat entre -90 e 90, lng entre -180 e 180, guardadas com 6 casas. `v_mensagens.local` some na mensagem apagada; a prévia da barra diz "Localização" (migration `20261202001000_local.sql`) |
| `chat.editar(mensagem, texto, mencoes)`, `chat.apagar(mensagem)` | Só o autor; guardam o texto anterior em `versoes` |
| `chat.marcar_fio_lido(fio, ate)` | Marca a thread como lida até a resposta `ate` (membro da conversa) |
| `chat.fio_nao_lidas(fio)` | Respostas não lidas da thread para quem está logado; 0 se não a segue. Segue a thread quem escreveu a mãe, quem respondeu e quem foi marcado nela (`chat._segue_fio`) |
| `chat.minhas_conversas()` | A barra lateral: nome a mostrar, não lidas (as da conversa mais as respostas não lidas das threads que a pessoa segue), menções não lidas (na thread, pela marca da thread), última mensagem, `foto` (o subcanal mostra a do canal), as três permissões, `pode_editar`, `criado_por` e `criado_em` |
| `chat.v_mensagens` | Mensagens com autor, menções, o número de respostas do fio e `respostas_nao_lidas` |
| `favoritas` (tabela) e `chat.favoritar(mensagem, sim)` | Estrela de cada pessoa nas mensagens (só ela lê as suas); só quem está na conversa favorita; apagar a mensagem tira a estrela de todos (gatilho `t_apagada_sem_favorita`). `v_mensagens.favorita` diz se quem está logado favoritou |
| `chat.buscar(texto, filtros, limite)` | Busca de mensagens: cada palavra (2 letras ou mais) precisa aparecer, sem acento e sem diferença de maiúsculas, também pela metade (`like` sobre `chat.normalizar(texto)`, com índice de trigramas `mensagens_busca`; extensões `unaccent` e `pg_trgm` no esquema `extensions`). Só conversas em que a pessoa está, nunca apagada, só o texto atual da editada, sem canais arquivados salvo `arquivados`. Filtros em jsonb: `canais` (vários) e `subcanais`, `onde` (`canais`, `conversas`), `fio`, `de`, `com`, `menciona`, `desde`, `ate`, `tipo` (`conversa`, `thread`, `link`), `objeto_id`, `nao_lidas`, `favoritas` (com ele o texto pode ficar vazio), `ordem` (`relevancia` por `word_similarity`, ou `recentes`). Até 200 resultados |

Quem usa precisa estar ativo e habilitado no chat (`pessoas.habilitacoes`). Mensagens, membros e canais vão para a publicação do Realtime, que respeita a RLS. O canal de sistema ainda é criado só pelo banco; a ligação com o Terrenos (chave por sistema e lista de quem vê) entra na fase 2.

## Chat central para os sistemas (#24)

Migration `20261208000100_sistemas.sql`, testes em `11_sistemas.sql`. Desenho em `docs/adr/0002-chat-central-para-sistemas.md`.

| Peça | O quê |
| --- | --- |
| `objeto_tipos` | Tipo de objeto de cada sistema: nome, ícone, `atalho` (único entre os ativos), `tem_canal`, `citavel`. Vêm cadastrados os do Terrenos (/t terreno, /m estudo de massa, /v viabilidade) |
| `objetos` | Objeto: `codigo` e `nome` (nome público curto), `url` (https), `pai_tipo`/`pai_id` (dois níveis), `restrito` (só quem vê cita), `ativo` |
| `objeto_leitores` | Quem vê (e-mail) e `admin`; a pessoa entra quando estiver habilitada no chat |
| `chaves` | Chave de cada sistema, só o resumo sha256; `chat.criar_chave(sistema, nome)` devolve a chave uma vez; `chat.revogar_chave(id)` (só administrador do cadastro) |
| `chat._sistema()` | Lê `x-chat-chave` de `request.headers`, devolve o sistema ou recusa |
| `chat.api_tipo(...)` e `chat.api_objeto(...)` | A API dos sistemas (papel `anon` ou `authenticated`, sempre com a chave). `api_objeto` com listas nulas não mexe em quem vê; muda o nome da conversa; inativo arquiva a conversa e os subcanais, ativo desarquiva |
| `chat._sincronizar` | Acerta a conversa com a lista: entra quem vê (`origem = 'sistema'`, fora da barra), sai quem entrou pelo sistema e não vê mais, papel pela marca `admin`; quem foi convidado fica |
| `chat.canal_do_objeto(sistema, tipo, id, criar)` | Para quem vê: a conversa do objeto, ou nula; com `criar`, cria (a do objeto de baixo como subcanal da do de cima) |
| `citacoes` | Objetos citados por mensagem, com o `rotulo` escrito ("Terreno A123"). `chat._citar` confere `chat._pode_citar`; `enviar` e `editar` ganham `p_citacoes` (`[{sistema, tipo, id}]`); `encaminhar` leva as citações; `v_mensagens.citacoes` (por `chat.citacoes_da`) traz rótulo, nome público, endereço e ícone atuais |
| `chat.tipos_citaveis()` e `chat.buscar_citaveis(sistema, tipo, termo, limite)` | A lista do / no compositor |

Subcanal criado à mão não tem mais objeto (antes copiava o do canal de cima); o índice `canais_objeto` vale para canal e subcanal.

## Testes

`bash supabase/tests/run.sh` sobe um Postgres 16 temporário, cria o mínimo do Supabase (`supabase/tests/base_supabase.sql`: papéis, `auth.users`, `auth.uid()`), aplica as migrations e roda `supabase/tests/[0-9]*.sql`. Precisa rodar como usuário sem privilégio de root (o CI usa `sudo -u postgres`).
