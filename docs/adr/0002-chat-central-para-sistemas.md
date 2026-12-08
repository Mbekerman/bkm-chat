# 0002: Chat central para os sistemas da BKM

Data: 8/dez/2026. Desenho aprovado pelo Moises ("pode sim").

## Contexto

O Moises quer o BKM Chat como o canal central da empresa, ligado ao Terrenos, ao ERP e a um CRM futuro (e a um MCP por cima), com grupos por empreendimento, tratativa, pedido de compra etc., e citações de terreno, estudo, cliente, corretor, título, nota ou pedido. A base da fase 1 já não citava o Terrenos no banco (canal de sistema = sistema + tipo + código), mas faltavam:

1. Citar objetos de outros sistemas (o @ só marca pessoas; /m e /v eram do chat do Terrenos).
2. Subcanal com objeto próprio (herdava o do canal de cima).
3. A regra de administrador era do Terrenos ("gestor do responsável atual").
4. A API dos sistemas e as chaves.

## Decisão

- **Cadastro de tipos de objeto por sistema** (`chat.objeto_tipos`): nome, ícone, atalho de citação (/t, /pedido...), se o tipo tem conversa e se pode ser citado. Cada sistema cadastra e muda os seus pela API.
- **Objetos** (`chat.objetos`): código, nome público curto, endereço para abrir no sistema, objeto de cima (a conversa do de baixo é subcanal da do de cima; continua em dois níveis), restrito ou aberto, ativo.
- **Quem vê e quem administra** vem do sistema dono, por e-mail (`chat.objeto_leitores`). O chat só aplica: quem vê entra na conversa; quem perde o acesso sai; o administrador é o que o sistema disser. Quem o administrador chamou só no chat fica. Cada sistema decide a sua regra de administrador (no Terrenos, o gestor do responsável e o diretor).
- **A conversa do objeto nasce na primeira mensagem** (`chat.canal_do_objeto(..., criar)`), nunca vazia.
- **Citação** = só o código e um **nome público curto** e neutro, que todos da conversa veem; valores, fornecedor e o resto ficam no sistema dono, que confere o acesso quando a pessoa clica no chip (decisão do Moises, 8/dez/2026). Cita quem vê o objeto (ou qualquer um, se o objeto for aberto).
- **A "tomada"**: funções da API chamadas com a chave pública do Supabase e a chave do sistema no cabeçalho `x-chat-chave` (guardada só como resumo sha256, criada e revogada pelo administrador do cadastro). Nenhum servidor novo. O MCP fica por cima dessas mesmas funções.
- O Terrenos é o primeiro cliente, pelo mesmo caminho que o ERP e o CRM vão usar.

## Consequências

- O chat continua sem ler o banco de nenhum sistema; o sistema é que manda as listas. Um sistema que esquece de mandar a mudança deixa a conversa desatualizada até a próxima chamada.
- O nome público aparece para todos da conversa: o sistema dono precisa mandar algo neutro (código e um apelido), nunca dado sensível.
- Avisos automáticos dos sistemas na conversa, a ligação do Terrenos (fila no banco dele chamando a API) e o MCP ficam para os PRs seguintes.
