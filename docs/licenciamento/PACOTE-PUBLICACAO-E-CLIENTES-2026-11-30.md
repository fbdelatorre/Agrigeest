# Pacote de instalação e clientes comerciais — 30/11/2026

O pacote foi montado e ensaiado a partir das 69 tabelas da captura real verificada. O PWA e o gestor foram adaptados ao perfil comercial e compilados com configuração fictícia para revisão. Não houve publicação no Supabase, ativação de licenças, merge na `main`, envio de emails ou geração de instalador.

## Artefatos privados

`checks.local/licensing-local/latest-publication-package.local.json` aponta para o último pacote aprovado, dentro do diretório protegido do backup. Ele reúne:

- `01-instalar.sql`: instalação atômica da estrutura e dos controles, sem ativação;
- `02-ativar-acesso.sql`: etapa separada, bloqueada por homologações e identificação do gestor com MFA;
- `03-pendencias.json`: condições que ainda impedem publicação/ativação;
- funções Edge e módulos compartilhados, configuração de autenticação dessas funções e modelos de variáveis com valores secretos vazios;
- manifesto de hashes dos componentes e do SQL montado, dump anterior e relatórios do ensaio.

Não copiar o diretório para o Git: o SQL gerado contém identificadores e titularidades privados. O empacotamento inclui somente arquivos de código permitidos e `.env.example`; não copia `.env.local` ou chaves privadas. A captura de origem é de uma etapa anterior: antes de uma execução real, ainda são necessários inventário e backup atualizados.

## Instalação e ativação separadas

O instalador confere o esquema esperado, a titularidade já confirmada, os membros e sua condição de administradores. Usa uma trava de instalação e bloqueia alterações concorrentes de perfis/instituições durante a conferência. Mudança de esquema, titularidade ou equipe interrompe o processo. Uma segunda instalação é recusada antes de criar novas licenças.

O seed do piloto é removido integralmente. Não são importados usuários, licenças, pagamentos, aparelhos ou convites fictícios do laboratório. Apenas a fazenda cuja titularidade foi confirmada recebe um vínculo inicial pendente, com sua identidade e membros preservados. A licença pendente não concede uso gratuito automaticamente e pode ser substituída pelo fluxo de licença paga ou receber cortesia explícita do gestor. As outras fazendas não recebem proprietários inferidos.

A configuração começa desativada e a matrícula operacional começa com `enforce=false`. O mapa público tem um roteador com execução como usuário: enquanto a fazenda não está ativada, executa a consulta legada respeitando RLS; quando ativada, usa a consulta licenciada filtrada por fazenda e safra, com autorização no servidor. Isso evita interromper mapas de outras fazendas durante a instalação.

A ativação depende de evidências registradas por manutenção privilegiada em `publication_approvals`: backend hospedado, clientes, emails e retorno operacional. Essa tabela não possui acesso para usuários ou `service_role`. O SQL também exige a conta administrativa já indicada pelo usuário, com email confirmado e MFA verificado. Mesmo após essa etapa, cobrança e emissão offline ficam desativadas até sua homologação específica. O ensaio confirmou que executar a ativação antes dessas condições falha sem alterar dados.

## Clientes

`VITE_LICENSING_COMMERCIAL` é opt-in e permanece desativado por padrão. O modo comercial exige projeto, URL e ambiente coerentes. PWA e gestor compartilham essa configuração; o gestor deixa de oferecer conversão de licença entre Sandbox e produção. Foram atualizados os links de checkout, a identificação do ambiente e a página de cadastro dos convites.

A sessão de produção conserva a mesma chave de armazenamento. Provas de aparelho continuam usando API, usuário e licença como escopo. Seleção de fazenda, perfis e concessões offline comerciais incluem o projeto/API, sem reutilizar autorizações do piloto. Caches antigos podem fornecer identidade para abrir a conta, mas não concedem permissão: acesso e escrita offline continuam dependendo de autorização assinada válida. Nenhum código de migração apaga filas, caches ou pedidos de pagamento pendentes.

O cadastro comercial aceita senha com oito caracteres, letras e números, e usa a página `/convite` para retorno de confirmação. Os dados de empresa e função continuam sendo obtidos da prévia autorizada do convite. Ferramentas de caixa de email local e avisos de teste não aparecem no modo comercial.

Os builds recusam chaves administrativas e chaves privadas de assinatura antes de gerar os arquivos do cliente. O modelo público está em `docs/licenciamento/cliente-comercial.env.example`. As credenciais Asaas, SMTP e a chave privada offline pertencem somente ao servidor.

A ponte Windows para abrir o checkout foi incluída no aplicativo principal, reutilizando a validação de endereço já existente. Ela aceita apenas os dois endereços HTTPS exatos do Asaas, com identificador restrito; o cliente escolhe o ambiente correto. Não houve alteração do armazenamento nativo de lançamentos. A compilação nativa e um instalador atualizado ainda não foram homologados nesta etapa.

## Evidências

- Instalação executada em duas bases novas e isoladas, sem rede ou portas expostas. As 69 tabelas originais mantiveram os registros; a origem restaurada e o contexto do piloto ficaram intactos.
- Falha deliberada antes do COMMIT revertida, reinstalação recusada e ativação antecipada bloqueada, com dados/metadados conferidos.
- Suítes SQL do mapa legado e do perfil comercial aprovadas. O cenário de outra fazenda sem licença é obrigatório, com dados fictícios revertidos.
- 37 testes automatizados aprovados; TypeScript do aplicativo, gestor e configuração Vite sem erros.
- Teste de navegador dos módulos reais: sessão, prova de aparelho, pedido de pagamento e fila IndexedDB preservados; contrato HTTP, assinatura, separação de conta/projeto, modo offline e vencimento aprovados.
- PWA e gestor compilados em modo comercial com projeto e chave fictícios, em diretórios de revisão separados. Os dois builds abriram no Edge sem erros de página. O cadastro simulado confirmou retorno à página correta e senha de oito caracteres, sem chamada à API real.

Os scripts são `rehearse-publication-package-local.mjs --isolated-only`, `build-release-client-review.mjs --review-only`, `tests/commercial-client.browser.mjs` e `tests/commercial-build.browser.mjs`. Índices e relatórios ficam em `checks.local/licensing-local/`, fora do Git. Os artefatos de revisão não servem para conectar usuários à produção.

## Emails e próximos passos

O usuário informou que não tem ou não conhece um serviço de envio próprio e mostrou o aviso de SMTP embutido no Supabase. A [documentação oficial](https://supabase.com/docs/guides/auth/auth-smtp) confirma que esse envio tem restrições e não é destinado à produção. A configuração SMTP do Auth atende confirmação de cadastro e recuperação; o endpoint atual de convites personalizados ainda utiliza o transporte local e precisa de adaptação ao serviço escolhido. Configurar apenas o painel SMTP não altera automaticamente esse endpoint.

Por isso `mail_verified` permanece falso. Nenhum provedor foi contratado ou escolhido automaticamente, e nenhum email real foi enviado. É necessário definir o serviço/remetente, adaptar e homologar os convites reais e configurar o SMTP de autenticação. Permanecem pendentes também a homologação hospedada do backend, chaves de assinatura e clientes fixadas, configuração Asaas real, atualização dos clientes e retorno operacional depois de uma publicação confirmada. O pacote não concede autorização automática para essas etapas nem presume risco zero.
