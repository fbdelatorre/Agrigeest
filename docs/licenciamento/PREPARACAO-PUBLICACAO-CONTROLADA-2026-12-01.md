# Preparação da publicação controlada — 01/12/2026

## Ponto de restauração do código

O código homologado de emails e recuperação de senha foi salvo no commit `9f66dd8`, na branch `codex/licenciamento-planejamento`. A tag `agrigest-antes-publicacao-controlada-2026-12-01` aponta para esse estado. A main permaneceu em `4520924`. Chaves, emails de teste, senhas, dumps e identificadores privados continuam fora do Git.

## Backup atualizado do banco real

A exportação foi iniciada em 01/12/2026 às 21:59 no horário de Brasília. A CLI exportou esquema, dados e papéis. Consultas somente leitura complementaram sete tabelas administrativas, propriedades dos papéis, sequências e contexto de comparação. O backup novo não substituiu nem removeu as cópias anteriores.

Foi feita uma restauração em um novo contêiner PostgreSQL isolado, sem rede nem portas publicadas. Foram conferidas 69 tabelas, com 5.610 registros no inventário, além de RLS, funções, privilégios e chaves estrangeiras. Os valores originais dos 62 blocos COPY foram comparados com os restaurados, incluindo precisão geográfica e dados de autenticação. O manifesto confirma `fullBackupComplete`, `restored`, `nativeCopyValuesVerified` e `storageFilesVerified`.

O índice privado `checks.local/latest-production-backup.local.json` aponta para essa exportação. O diretório usa ACL restrita ao proprietário, SYSTEM e administradores. Nenhum lançamento da aplicação foi alterado na produção. A exportação lógica não inclui segredos externos de provedores, configurações do painel nem filas offline dos aparelhos e não equivale a recuperação contínua por instante.

## Ensaio do pacote atual

`scripts/rehearse-publication-package-local.mjs --isolated-only` montou e executou o pacote atualizado sobre bases novas derivadas do backup restaurado. O ensaio passou para:

- preservação dos registros das 69 tabelas originais;
- reversão integral de uma falha deliberada antes do COMMIT;
- recusa de instalação duplicada;
- bloqueio de ativação antes da homologação hospedada;
- mapa legado para fazenda ainda não ativada;
- perfil comercial, permissões e segregação;
- manutenção da origem restaurada e do contexto do piloto.

O novo pacote privado contém o transporte de convites Resend e os modelos de segredos com valores vazios. O índice `checks.local/licensing-local/latest-publication-package.local.json` aponta para os artefatos atuais. A instalação e a ativação são etapas separadas. Cobranças, emissão de autorização offline e aplicação das restrições comerciais permanecem desativadas no pacote inicial.

Os builds comerciais de revisão do PWA e do gestor passaram novamente. O teste no navegador confirmou abertura, cadastro e recuperação de senha usando API simulada. Os 11 testes de configuração comercial, convites, transporte e persistência do segredo do piloto passaram. Os artefatos de revisão usam um projeto fictício e não servem para conectar à produção.

## Situação e próxima publicação

Nesta etapa nenhum SQL de instalação, função Edge ou cliente foi publicado no projeto real. Nenhuma licença real foi ativada e não houve merge na main. A publicação hospedada ainda precisa validar segredos e remetente no servidor, emails de autenticação e de convite, assinatura offline, Asaas e comportamento dos clientes. O teste de convite já aprovado usa Resend real com banco/cliente locais; não comprova sozinho o ambiente hospedado.

O próximo passo é instalar de forma controlada a estrutura inativa, após conferir novamente o projeto e o estado atual contra o pacote, e então homologar o backend hospedado sem liberar cobrança nem aplicar restrições aos usuários. Qualquer mudança de esquema, titularidade ou equipe deve interromper essa instalação. Se o tempo ou novas alterações tornarem a captura inadequada, atualizar o backup antes de executar a publicação. O retorno operacional após publicação também exige validação antes da ativação e do merge.
