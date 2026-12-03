# Preparação da credencial Asaas de produção — 03/12/2026

A chave informada pelo titular foi validada por uma consulta GET à situação cadastral da conta em produção. HTTP 200. Aprovação geral, documentação e informações comerciais: APPROVED. Dados bancários: PENDING. Não foram consultados saldos, clientes nem cobranças para validar a credencial.

A credencial foi instalada exclusivamente como `AGRIGEST_LICENSE_ASAAS_API_KEY` no projeto `qnhykflwwihdpahvktmb`. Os hashes de todos os demais segredos foram comparados antes e depois e permaneceram iguais. Os controles `AGRIGEST_HOSTED_LICENSING_ENABLED` e `AGRIGEST_LICENSE_ASAAS_ENABLE_PRODUCTION` permaneceram falsos. Nenhuma tabela ou registro agrícola foi modificado; nenhuma cobrança foi criada. Os arquivos de credenciais e evidências ficam em `checks.local`, ignorado pelo Git.

A biblioteca do checkout foi preparada para exigir uma página de retorno explícita em produção. Aceita apenas `/pilot-plans` nos endereços confiáveis do projeto, sem parâmetros, credenciais ou fragmentos. O retorno continua indicando processamento e nunca confirma pagamento. O sandbox local mantém seu endereço fixo. Essa alteração de código ainda não foi publicada nas funções remotas nem integrada à main.

Os próximos requisitos para liberar contratação são: conferir os preços configurados, concluir a configuração e validação dos webhooks/reconciliação em produção, publicar os controles específicos de cobrança e habilitar os clientes autorizados. A aprovação cadastral geral não resolve automaticamente a pendência de dados bancários; o titular deve conferi-la no Asaas. Não foi presumido que essa pendência bloqueia toda operação da API.

O primeiro pagamento permanece previsto para o momento da contratação. A ativação depende da confirmação verificada pelo servidor, não de um redirecionamento do navegador. A cortesia e as permissões já concedidas não foram alteradas.

Referência: https://docs.asaas.com/reference/consultar-situacao-cadastral-da-conta
