# Contratação comercial em endereço separado — 03/12/2026

Atualização posterior: [cancelamento respeitando o período pago e reativação sem cobrança dentro desse período](CANCELAMENTO-PERIODO-PAGO-2026-12-03.md). Essa atualização também registra o endereço mais recente da tela de planos; o endereço desta etapa permanece autorizado.

A contratação foi liberada em https://6b11e5e55f8482b052af86de--agrigeest.netlify.app/pilot-plans. O site principal e a main não foram substituídos. Os aplicativos Android e Windows já entregues não foram recompilados nesta etapa; a nova tela pode ser acessada pelo navegador nesses dispositivos.

## Preços conferidos

O titular preencheu os oito preços no gestor. A consulta ao Supabase confirmou os mesmos valores para fazenda e consultoria:

| Item | Mensal | Anual |
|---|---:|---:|
| Plano base | R$ 300,00 | R$ 3.000,00 |
| Cada usuário adicional | R$ 50,00 | R$ 500,00 |

Os limites permanecem: quatro usuários incluídos, seis aparelhos para fazenda ou cinco para consultoria, com dois aparelhos a mais por usuário adicional. Nenhum preço foi inventado ou alterado pelo agente. Os preços foram comparados novamente dentro da transação de liberação.

## Comportamento

O catálogo apresenta os valores disponíveis e impede a consulta/contratação de opções sem preço. Plano base sem adicionais continua possível quando somente o preço de adicionais estiver ausente. O valor exibido é uma prévia: cotação, criação da solicitação e reserva do checkout conferem valores no servidor.

O primeiro pagamento vence na contratação, sem período gratuito. O checkout existente utiliza cartão de crédito recorrente hospedado no Asaas. Criar uma solicitação ou retornar do Asaas não concede cobertura. A confirmação exige consulta autenticada ao provedor e vínculo com o contrato, cliente, valor e ambiente corretos. A interface tem link de pagamento separado e ação para conferir o pagamento, sem marcar recebimento pelo próprio usuário.

## Liberação e preservação

`billing_enabled` foi habilitado no banco, junto aos controles exclusivos `AGRIGEST_HOSTED_CHECKOUT_ENABLED` e `AGRIGEST_LICENSE_ASAAS_CONTRACTING_ENABLED`. O bloqueio geral `AGRIGEST_HOSTED_LICENSING_ENABLED` e o antigo controle amplo `AGRIGEST_LICENSE_ASAAS_ENABLE_PRODUCTION` permanecem falsos.

Foram atualizados somente os endpoints de checkout, conferência de pagamento, processamento, autorização offline e convites. O retorno aponta exatamente à nova página de planos. As origens anteriores das duas versões web e dos aplicativos nativos foram mantidas; o novo endereço foi acrescentado por controles separados. As URLs anteriores de Auth foram preservadas. Convites continuam com seu destino já configurado anteriormente.

A rotina agendada também observa alterações de assinaturas pendentes, para enviar cancelamentos e mudanças de adicionais solicitados pelos titulares. A consulta vazia não dispara chamadas ao provedor. A nova condição foi ensaiada em cópia sem rede e revertida.

As tabelas públicas, licenças, pagamentos e pedidos existentes foram comparados antes/depois e preservados. As demais funções e segredos foram conferidos. Nenhum pedido, pagamento, cliente ou assinatura foi criado pelo agente. A ativação não transfere pendências offline entre origens: continuar usando cada instalação existente até sincronizar suas próprias pendências.

## Validação e limite

99 testes unitários passaram; a checagem TypeScript passou. Testes de navegador com catálogo fictício verificaram ausência de preço, adicionais, cálculo do pagamento inicial e recuperação de falhas. O PWA passou no ciclo offline com estoque/operações carregados, monitoramento/recomendação/chuva, reabertura, identidade, bloqueios e sincronização sem duplicação. A ativação inicial do service worker recebe até 30 segundos no teste, em vez do limite geral de 12 segundos.

Na versão publicada foram conferidos integridade dos arquivos, login em largura de celular e retorno da recuperação de senha com envio interceptado. Os endpoints exigiram sessão e recusaram origens desconhecidas. O teste do primeiro vencimento na contratação usa provedor simulado; não houve pagamento real de ponta a ponta. Uma compra nesse endereço é real e deve ser iniciada conscientemente pelo titular. No plano mensal sem adicionais, o primeiro pagamento será de R$ 300,00.

## Reversão dirigida

O ponto anterior, pacotes das cinco funções, hashes e configuração estão no diretório privado indicado por `checks.local/licensing-local/latest-commercial-checkout.local.json`. Os arquivos `disable-contracting.env` e `disable-contracting.sql` desligam novas contratações e repõem a condição anterior da rotina, sem excluir licenças, pagamentos, pedidos ou histórico. A reconciliação de pagamentos pode continuar ativa. Preservar as origens de instalações que já tenham pendências; não restaurar o banco inteiro sobre dados mais recentes e não limpar o armazenamento dos aplicativos.
