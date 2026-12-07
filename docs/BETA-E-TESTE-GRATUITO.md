# Beta, avaliação e pagamentos

O modo de lançamento é uma configuração privada do servidor. A instalação das políticas mantém o modo anterior; não inicia o beta automaticamente. O gestor da plataforma pode alternar os modos com MFA, controle de versão e histórico administrativo.

Durante o beta, os caminhos de compra, criação de checkout e retomada de cobrança são bloqueados no servidor, inclusive para clientes antigos. Assinaturas existentes entram na fila de interrupção; pagamentos já recebidos não são estornados. O gestor deve conferir a conclusão das interrupções antes de encerrar o beta. A saída não retoma assinaturas automaticamente.

A criação gratuita provisiona uma fazenda ou consultoria com sua própria licença, instituição quando aplicável, vínculo operacional e cotas normais. RLS, funções, convites e autorização de aparelhos permanecem exigidos. Nenhum dado de outras fazendas é copiado.

Na versão comercial, a primeira concessão de avaliação por titular pode durar 15 dias. O prazo vem do servidor e não recomeça por outro pedido ou nova fazenda. Não há cartão obrigatório, pagamento automático ou exclusão ao vencer. Autorizações offline novas terminam no menor prazo entre sete dias e a cobertura válida das licenças envolvidas. Aparelhos já offline revalidam ao reconectar; não recebem mudanças instantâneas.

A contratação de uma empresa criada no beta ou na avaliação utiliza a mesma licença e organização. Cadastros, equipe e aparelhos são mantidos. O servidor confere titularidade, preço, período, capacidade e pedidos pendentes. Adicionais não são liberados antecipadamente por um teste em andamento.

## Pix

O checkout recorrente do Asaas aceita cartão. Pix utiliza `DETACHED`, para um período mensal ou anual, sem criar assinatura automática. A renovação requer outro pagamento após o período vigente; o aplicativo não promete Pix Automático.

A notificação recebida é apenas uma pista. O reconciliador consulta o pagamento por GET autenticado no Asaas, valida valor, ambiente, cliente e identidade do checkout. Apenas a rotina de serviço com lease válido pode registrar a cobertura. Um mesmo pagamento não estende a validade duas vezes. Estorno ou reembolso remove sua elegibilidade; cancelar a renovação preserva a cobertura já paga.

## Validação

`tests/beta-pix.test.mjs` cobre o formato de checkout e a conferência dos fatos financeiros. `tests/beta-plans.browser.mjs` testa beta, criação, checkbox de avaliação, transição e escolha do Pix em computador e celular, sem serviços reais. `tests/beta-trial-pix.sql` deve ser executado exclusivamente em uma cópia isolada do PostgreSQL e termina com rollback.

As políticas ficam em `licensing-server-local/commercial/beta-trial-policy.sql` e `pix-period-policy.sql`. São aditivas e reaplicáveis. Antes de publicar, preservar definições, proprietários e permissões das funções instaladas e conferir os registros agrícolas e de autenticação. A restauração de código não reativa contratos financeiros interrompidos.
