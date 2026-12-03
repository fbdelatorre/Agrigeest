# Webhook Asaas de produção cadastrado — 03/12/2026

Situação posterior: o recebimento foi publicado e o webhook ativado na etapa documentada em [Reconciliação ativa](RECONCILIACAO-ASAAS-ATIVA-2026-12-03.md). Este documento registra o cadastro inicial desativado.

Foi cadastrado um único webhook, inicialmente desativado, na conta de produção cuja chave foi fornecida pelo titular. A inspeção anterior encontrou zero webhooks; a posterior encontrou exatamente o cadastro criado. Não foram criadas cobranças, assinaturas ou clientes, nem alterados dados agrícolas.

- Destino: `https://qnhykflwwihdpahvktmb.supabase.co/functions/v1/asaas-webhook`.
- Nome: `AgriGest - Licencas - Producao`.
- Entrega sequencial, API 3, webhook desativado e fila não interrompida.
- Email de notificações: conta do gestor informada pelo titular.
- Token distinto da chave API, comparado com o hash do segredo já instalado no Supabase antes do cadastro; não houve rotação.
- 25 eventos: quatro de checkout, quatro de assinatura e dezessete de cobrança, incluindo confirmação, recebimento, vencimento, exclusão/restauração, estornos e chargebacks.

A resposta de criação e a configuração consultada posteriormente foram comparadas. As evidências completas ficam em diretório privado protegido, indicado por `checks.local/licensing-local/latest-asaas-webhook.local.json`; contêm segredos e não devem ser compartilhadas nem versionadas. O script verifica a existência do destino antes de criar e recusa duplicá-lo. Em caso de falha ou timeout na criação, inspecionar primeiro o Asaas em vez de repetir o POST.

O cadastro não significa integração comercial ativada. Os bloqueios gerais do servidor e de uso da API de produção continuam desligados; não houve alteração desses controles. A ativação do recebimento e a validação ponta a ponta da reconciliação permanecem para a etapa de publicação do backend comercial. Eventos de assinatura/checkout são informativos no reconciliador atual; pagamentos são conferidos por consulta autenticada ao provedor antes de qualquer efeito financeiro. Um redirecionamento não confirma pagamento.

Referências: [criação](https://docs.asaas.com/reference/criar-novo-webhook), [eventos de cobrança](https://docs.asaas.com/docs/webhook-para-cobrancas), [eventos de assinatura](https://docs.asaas.com/docs/subscription-events).
