# Homologação web de autenticação

## Preparação concluída

A página em `auth-homologation/` usa o cliente Supabase e a tela de recuperação de senha do aplicativo. Oferece somente cadastro sem fazenda/função, login, recuperação de senha e conferência de leitura após autenticação. Não carrega os formulários de operações, estoque ou lançamentos agrícolas e não instala service worker. O aviso informa que cadastro e troca de senha afetam a conta real.

O gatilho existente `public.handle_new_user` foi conferido no backup: sem metadados de função/empresa, cria perfil sem instituição, sem cargo e com `is_admin=false`. A página não envia metadados para assumir esses vínculos. Atribuir fazenda e função continua dependendo do convite autorizado.

`scripts/build-auth-web-homologation.mjs --prepare-only` compilou o preview com o projeto real e somente a chave pública de acesso. Os arquivos publicáveis passam por uma lista permitida e são registrados com hashes. Credenciais de Netlify, SMTP, Asaas e chaves privadas não entram no build. Headers do pacote solicitam no-store, noindex e conexão limitada ao Supabase previsto.

A checagem TypeScript e `tests/auth-web-homologation.browser.mjs` passaram. No navegador, todas as chamadas externas foram interceptadas: cadastro sem fazenda/função, destinos de retorno de confirmação/recuperação, definição de nova senha, conta conectada, contagem de áreas/produtos somente por GET/HEAD e ausência de service worker. Nenhum email real ou lançamento foi criado por esses testes.

## Publicação preparada, pendente de credencial

`scripts/publish-auth-web-draft.mjs --draft-only` prepara uma publicação Netlify com `draft=true`, usa somente o pacote conferido e verifica que o identificador do deploy principal permanece igual. Recusa repetir automaticamente uma tentativa já criada. O preview é de autenticação; não substitui `agrigeest.netlify.app` e não altera a origem ou os dados offline da aplicação atual.

Não foi encontrada autenticação CLI Netlify nesta sessão. Foi preparado o arquivo ignorado pelo Git `checks.local/licensing-local/netlify-auth.local.txt` e solicitado ao usuário um token de publicação salvo nele, sem envio pelo chat. O usuário confirmou o preenchimento, e o draft foi publicado em `https://6b0f75178f0bc4f8390fe739--agrigeest.netlify.app`. A API confirmou que o deploy principal permaneceu o mesmo. O índice privado do pacote é `checks.local/licensing-local/latest-auth-web.local.json`.

## Retornos e emails reais

A configuração gerenciada do Supabase foi lida para um diretório privado. A captura trouxe retorno padrão localhost e lista adicional vazia. A configuração puxada pela CLI não abrange todos os campos SMTP: a comparação completa posterior confirmou SMTP habilitado no Resend, porta 465 e remetente no domínio verificado. Nenhuma chave foi exibida.

Após o draft estar pronto, foram adicionados somente seus dois retornos exatos `/login` e `/recuperar-senha`. Foi usado um arquivo privado mínimo contendo apenas `auth.additional_redirect_urls`. A comparação anterior confirmou uma única alteração declarada. A comparação depois do push confirmou que todos os outros parâmetros, incluindo SMTP, MFA, limites, banco e destinos anteriores, permaneceram iguais. O retorno padrão não foi alterado.

`tests/auth-web-published.browser.mjs` passou no endereço real em desktop e celular: login, cadastro e recuperação abriram sem erros de página ou transbordamento horizontal e sem service worker. O teste não enviou formulários e não alterou contas. Continua pendente o teste manual com email do próprio usuário: login real e leitura, recuperação e confirmação do link e, para validar confirmação de cadastro, uma conta própria nova sem fazenda e sem função. A recuperação muda a senha da conta real. Não marcar emails como homologados antes do recebimento e da conclusão do link.

As funções hospedadas e os controles de licença/cobrança continuam desativados. A main permanece intacta. O preview preparado não substitui a homologação futura do fluxo comercial habilitado.
