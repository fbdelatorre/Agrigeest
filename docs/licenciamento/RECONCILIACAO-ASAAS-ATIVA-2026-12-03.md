# Recebimento e reconciliação Asaas ativos — 03/12/2026

Situação posterior: os preços foram preenchidos pelo titular e a contratação foi liberada em endereço separado, conforme [Contratação comercial web](CONTRATACAO-COMERCIAL-WEB-2026-12-03.md). Este documento registra a etapa anterior, em que vendas permaneciam bloqueadas.

O webhook de produção foi ativado depois da publicação e verificação do receptor e do processador no projeto `qnhykflwwihdpahvktmb`. Essa etapa habilita o recebimento e a consulta de fatos financeiros; não libera contratação nem criação de cobranças.

## Controles e publicação

- Foram publicados somente `asaas-webhook` e `asaas-reconcile`. Os metadados das demais funções foram comparados e preservados.
- Os controles gerais `AGRIGEST_HOSTED_LICENSING_ENABLED` e `AGRIGEST_LICENSE_ASAAS_ENABLE_PRODUCTION` permanecem falsos; o banco mantém `billing_enabled=false`.
- Os novos controles específicos `AGRIGEST_HOSTED_RECONCILIATION_ENABLED` e `AGRIGEST_LICENSE_ASAAS_RECONCILIATION_ENABLED` estão verdadeiros. O receptor exige token próprio; o processador exige autenticação de worker ou gestor autorizado.
- Uma tabela privada com RLS guarda a habilitação da reconciliação. Sete funções financeiras passam a exigir esse controle separado, preservando as validações de ambiente, contratos, valores, cliente, leases e idempotência.
- A rotina de reconciliação nesse modo não executa a fila de alterações de assinaturas: não altera valores ou suspende assinaturas no provedor.
- O retorno explícito de checkout foi preparado no código, mas a função `asaas-checkout` não foi republicada nesta etapa. O bloqueio de vendas continua efetivo.

## Repetição e autenticação

Foram habilitadas as extensões `pg_cron` e `pg_net`. Uma rotina a cada minuto procura eventos pendentes, tentativas já elegíveis e processamento interrompido. Sem pendências, não faz chamadas HTTP. Os limites de tentativas, backoff e fila de revisão já existentes permanecem.

O token do worker fica no Vault. As requisições agendadas levam apenas assinatura HMAC com validade de dois minutos, destinada ao processador, e corpo vazio. O token permanente não é colocado na fila HTTP. Foram verificadas a assinatura gerada pelo próprio PostgreSQL e a resposta HTTP 200 com fila vazia.

## Evidência e limites

- Ensaio em nova cópia PostgreSQL sem rede: instalação, bloqueio inicial, permissão de serviço, negação ao usuário comum, isolamento Sandbox/produção, deduplicação e processamento de evento informativo. As inserções de teste foram revertidas na cópia.
- Servidor real: ausência de token rejeitada; corpo inválido autenticado rejeitado antes da persistência; worker autenticado e agendamento via `pg_net` retornaram `idle`; endpoints de contratação continuaram HTTP 503.
- Contagens e hashes das tabelas públicas, licenças e pagamentos foram comparados e preservados. Nenhum pagamento, cliente ou assinatura foi criado. A tabela técnica de processadores pode receber sua linha ociosa de controle.
- 97 testes unitários passaram. Ainda não houve pagamento real nem evento financeiro emitido pelo Asaas para validar a concessão efetiva de cobertura. A ativação do webhook não comprova esse teste financeiro.

As definições anteriores, SQL de reversão, pacote anterior das duas funções e evidências ficam no diretório privado indicado por `checks.local/licensing-local/latest-asaas-reconciliation.local.json`. Há cópia completa restaurada do banco anterior à etapa; os arquivos privados não devem ser versionados.

## Reversão dirigida

Primeiro desativar o webhook no Asaas. Depois desligar os dois controles específicos de reconciliação, desativar a tarefa `agrigest-asaas-reconciliation-v1` e colocar `licensing_private.reconciliation_configuration.enabled=false`. O `rollback.sql` privado repõe as sete definições anteriores, mantendo a tabela de configuração para preservar evidência. O pacote `edge-before` permite restaurar os dois endpoints. Não restaurar o banco inteiro sobre lançamentos mais recentes e não excluir a caixa de eventos, histórico ou filas locais.

Uma cópia de banco contendo Cron deve permanecer sem rede e com seus agendamentos desativados antes de qualquer liberação de rede. Nunca permitir que um ambiente restaurado execute a tarefa contra o endpoint de produção.

Referências: [agendamento no Supabase](https://supabase.com/docs/guides/functions/schedule-functions), [atualização do webhook](https://docs.asaas.com/reference/atualizar-webhook-existente).
