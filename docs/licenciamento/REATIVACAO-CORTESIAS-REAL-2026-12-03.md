# Reativação de cortesias no gestor real — 03/12/2026

Painel atualizado: https://6b115365226e4a02a4ff46df--agrigeest.netlify.app . A conta administrativa continua sendo a já designada no servidor, com MFA obrigatório. O painel anterior permanece disponível, sem substituir o site principal.

## Lacuna corrigida

O aplicativo já oferecia ao titular cancelar uma cortesia e solicitar sua reativação, mas o novo gestor de cortesias e preços não consultava nem apresentava essas solicitações no ambiente comercial. O painel de aprovação existia somente no modo piloto.

O gestor real agora consulta `admin_pending_reactivations` e exibe as solicitações na aba Licenças e cortesias. A aprovação usa `admin_approve_reactivation`, com identificação da licença, versão da solicitação, motivo e chave de idempotência. As funções já existiam no servidor real e foram conferidas em somente leitura; nenhuma função SQL, tabela ou RLS precisou ser alterada.

A lista mostra titular, empresa e validade. Cortesias vencidas não oferecem aprovação direta: mostram uma ação para revisar a validade no detalhe da licença. Licenças pagas permanecem dependentes de pagamento e não recebem esse botão. Aprovar uma cortesia conserva validade e limites existentes. A ação é traduzida no histórico como Reativação aprovada.

Também foi corrigida, no código do aplicativo para a próxima compilação, a mensagem de cancelamento que ainda dizia licença de teste. A publicação desta etapa é apenas do gestor; não exige reinstalar o APK para consultar ou aprovar solicitações.

## Verificações realizadas

- TypeScript aprovado e cinco testes existentes de equipes, aprovação de aparelhos, dispositivos, planos e política administrativa aprovados. Esses testes cobrem troca de função com controle de versão, desligamento com revogação de aparelhos e preservação de conta, além de delegação restrita de consultoria.
- Navegador com dados fictícios: conta indevida recusada, MFA exigido, solicitação gratuita aprovada uma vez, solicitação paga sem botão, cortesia vencida direcionada à revisão e layout móvel preservado. Criação, concessão, retirada e preços também continuaram passando.
- PostgreSQL de uma nova cópia do backup real, sem rede e sem portas: titular cancelou a licença fictícia, continuou consultando sua situação e pediu reativação; aprovação pelo próprio titular ou sem MFA foi recusada. O gestor com MFA listou e aprovou a solicitação; repetição não duplicou evento. Versão antiga, cortesia vencida e licença paga foram recusadas pelas funções reais.
- Todo o ensaio sofreu ROLLBACK. Hashes de todos os registros e metadados de segurança da cópia permaneceram iguais.
- Publicação: arquivos comparados por SHA256, tela anônima restrita ao login, conta administrativa exclusiva com MFA e cobrança ainda desligada. A conferência remota confirmou que as funções de reativação são comerciais e não carregam a antiga restrição de base local.

Nenhuma licença real foi cancelada, reativada ou renovada pelo agente. Nenhuma equipe real foi alterada, nenhum email foi enviado e não houve cobrança. A main e o site principal permaneceram intactos.

## Pontos preservados e continuidade

A autorização offline continua limitada ao prazo já definido e revalidada na reconexão; cancelamento ou desligamento não apagam pendências do autor. A aprovação de reativação não transfere titularidade ou acesso entre empresas. Cotas de usuários/aparelhos e regras de consultoria permanecem conferidas no servidor.

Cobrança de produção continua aguardando a chave do Asaas e a configuração dos preços pelo titular. O desligamento pode manter a cota contratada; redução e cobrança de adicionais pagos seguem o fluxo financeiro próprio já testado, sem habilitação de produção nesta etapa.

O código anterior está na tag `agrigest-antes-reativacoes-gestor-2026-12-03`. Estados e relatórios são privados, indicados por `checks.local/licensing-local/latest-manager-operations.local.json`. Retornar ao código/painel anterior não remove eventos administrativos que venham a ser registrados pelo titular: cada alteração real deve ter retorno dirigido, preservando registros posteriores, sem restaurar um dump completo sobre produção.
