# Segurança

Estado em 2/dez/2026: ainda não há banco, serviço nem segredo. Regras que valerão desde o primeiro código:

- Login só pelo Google do Workspace @bkm.com.br; sem e-mail e senha.
- Toda tabela com RLS; cada mensagem só é lida por quem é membro do canal.
- Conversa individual: só quem está nela lê, sem tela de acesso para a diretoria. Acesso excepcional só por pedido formal, registrado.
- Cada sistema ligado tem a própria chave de API, guardada só como hash; nunca no repositório.
- Os sistemas não leem o banco do chat, e o chat não lê o banco deles.
- Lista de pessoas do Google Workspace lida só com permissão de leitura do diretório.
