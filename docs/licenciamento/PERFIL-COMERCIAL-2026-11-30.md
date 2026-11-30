# Perfil comercial de licenças — ensaio de 30/11/2026

O arquivo `licensing-server-local/commercial/runtime-profile.sql` substitui as dependências de execução exclusiva no piloto por regras explícitas de ambiente e capacidades. Foi instalado e testado somente em uma nova base do contêiner de quarentena, sem rede ou portas publicadas. Não foi aplicado ao Supabase real, ao piloto aberto ou à `main`.

## Regras de configuração

A nova tabela privada `backend_configuration` começa com ambiente e projeto vazios, e com operação, cobrança, emissão offline e aprovação de produção desativados. Não contém chaves. Não existe RPC que permita ao proprietário, funcionário, consultor, gestor ou `service_role` habilitar essas opções. A configuração inicial exige manutenção SQL privilegiada no processo de publicação.

Depois de definido, o ambiente e o projeto não podem ser trocados por UPDATE. Produção exige aprovação explícita antes de habilitar qualquer capacidade. Operação, cobrança e offline possuem controles separados; a emissão offline exige operação e offline habilitados, enquanto compra/checkout/processamento financeiro exigem operação e cobrança habilitadas. A configuração permanece desativada ao concluir os ensaios.

`test_mode` foi preservado como identificação da origem da licença: verdadeiro para Sandbox e falso para produção. Ele não é mais uma exigência universal para a licença funcionar. O gestor não pode converter uma licença existente entre ambientes: a função antiga de alteração passa a rejeitar a operação. Licenças novas recebem o ambiente a partir da configuração do servidor.

O nome interno `require_pilot_billing` foi mantido para compatibilidade das chamadas auditadas, mas sua implementação agora valida sessão e ambiente configurado. Não depende do nome do banco local. Ele não ativa cobrança por si só.

## Controles preservados e ampliados

- Dispositivos, equipe e acesso operacional validam a licença no ambiente configurado. Foram mantidas as cotas de quatro usuários, seis dispositivos por fazenda ou cinco por consultoria e mais dois dispositivos por usuário adicional.
- O acesso de leitura ao histórico permanece disponível para quem mantém o vínculo quando a licença é cancelada. Escritas exigem licença válida, papel permitido, capacidade e dispositivo autorizado.
- O banco não permite visualizar licenças e históricos financeiros de outro ambiente através das políticas de leitura autenticada adicionadas ao perfil.
- As chamadas de compra, checkout, confirmação canônica e processamento de assinatura conferem a capacidade financeira e o ambiente. As regras de preço, idempotência, locks, pagamento e cotas das implementações anteriores foram preservadas.
- O vínculo de uma licença paga com a empresa exige pagamento canônico elegível do ambiente correspondente. Repetir a confirmação do mesmo pagamento não amplia sua cobertura.
- Cortesias continuam sob gestão administrativa com sessão e MFA verificado. A reativação administrativa só aceita cortesia; uma licença paga continua dependendo de novo pagamento para reativar.
- A autorização offline passa a emitir `agrigest-offline-v1:<project_ref>`, com limite de sete dias e de validade das licenças, sem ampliar módulos ou permitir baixa de estoque offline.

O SQL contém definições explícitas e revisáveis das funções alteradas. Não executa uma substituição global de `test_mode`, não reclassifica licenças existentes e não importa dados do piloto. Os controles privados e as restrições de execução existentes foram mantidos; funções novas possuem revogação explícita de acesso.

## Ensaios realizados

```powershell
node scripts/rehearse-commercial-profile-local.mjs --isolated-only
node scripts/test-offline-backend-db-local.mjs --commercial-only
node scripts/audit-backend-publication-local.mjs --commercial-only
```

O executor cria outra base aleatória a partir do ensaio de migração anterior. Ela possui 95 tabelas antes do perfil comercial, incluindo as 69 da captura real e o suporte a licenças já ensaiado. Todas as 95 mantiveram os hashes dos registros após a instalação. O perfil acrescenta apenas sua tabela de configuração, com uma linha inicial desativada.

Uma falha deliberada antes do COMMIT foi revertida sem alterações parciais. Reaplicar o perfil conservou dados e metadados de segurança. A base de origem também foi conferida novamente e permaneceu intacta.

Passaram a suíte operacional, adaptada exclusivamente no guard do nome da base e na configuração temporária Sandbox, e a nova suíte comercial. Os cenários comerciais simulam produção somente dentro de uma transação revertida: não usam chaves nem chamadas ao Asaas. Eles verificam:

- configuração inicialmente desativada, proteção contra alteração por usuário/serviço e exigência de aprovação de produção;
- imutabilidade de ambiente, invisibilidade de licença Sandbox em produção e impossibilidade de conversão pelo gestor;
- criação e reativação de cortesia por administrador com MFA, sem permitir esse atalho para licença paga;
- cotas de usuários/dispositivos por tipo e adicional;
- compra pendente, checkout com valor do servidor, pagamento validado, replay e vínculo de empresa;
- impedimento de confirmação de pagamento pelo usuário e de webhook do ambiente errado;
- dispositivo autorizado, audiência offline do projeto, cancelamento em leitura e reativação paga sem liberação antecipada;
- bloqueio de novas compras e processamento financeiro com capacidade desativada.

Também passaram os seis cenários do emissor compartilhado contra a RPC real desse novo perfil: concessão válida, validade menor, aparelho revogado, licença cancelada, sessão encerrada e fazenda indevida. Cada cenário sofreu ROLLBACK e teve dados e metadados comparados antes/depois.

Passaram ainda 29 testes automatizados de cobrança, assinatura offline, geração de guardas SQL, backup e critérios de publicação. Os três scripts alterados passaram na verificação de sintaxe.

O diagnóstico encontrou zero rotinas de licenciamento com as antigas restrições explícitas de piloto. Oito definições ainda usam `test_mode` intencionalmente para definir ou conferir o ambiente: criação de licença, confirmação/contexto de cobrança, consulta de pagamento, predicado de ambiente e as implementações privadas de compra, reserva e adicionais. Essas verificações foram preservadas; não devem ser removidas.

## Evidências e publicação pendente

`checks.local/licensing-local/latest-commercial-rehearsal.local.json` aponta para o último ensaio concluído. A pasta protegida contém dump anterior ao perfil, hashes, inventário final e relatórios das suítes, da emissão offline e da auditoria. Ela permanece ignorada pelo Git, e o contêiner foi desligado. Os endereços web do piloto continuam apontando para a base anterior.

Este SQL é um complemento à estrutura ensaiada, não um instalador independente para um projeto vazio. O pacote de publicação ainda precisa reunir as dependências e o vínculo inicial autorizado das fazendas existentes, sem atribuir proprietários não confirmados ou converter as cortesias de teste do ensaio em licenças reais.

A próxima etapa é preparar e validar esse pacote completo, a atualização dos clientes e a configuração hospedada do emissor e do Asaas. O gestor precisará deixar de chamar a antiga opção de conversão de ambiente, e os clientes precisarão receber a chave pública e a audiência fixadas do projeto real. A homologação do webhook/provedor de produção e o retorno operacional após publicação confirmada também continuam pendentes. Nenhuma assinatura ou cobrança real foi habilitada nesta etapa.
