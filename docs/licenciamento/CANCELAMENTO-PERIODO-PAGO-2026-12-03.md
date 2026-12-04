# Cancelamento da renovação e aproveitamento do período pago — 03/12/2026

Cancelar uma licença paga agora encerra a renovação e mantém o acesso durante a cobertura já confirmada. A reativação dentro dessa cobertura é imediata e reaproveita o pagamento; vencimento, estorno ou ausência de cobertura válida exigem novo pagamento. A regra de aprovação das cortesias permanece separada.

Tela atualizada: https://6b121156ee437df96dd1ab3e--agrigeest.netlify.app/pilot-plans.

## Acesso, renovação e cobrança

A coluna `licensing.licenses.cancel_at_period_end` distingue o acesso pago da renovação. Enquanto há cobertura, a licença permanece ativa com a validade preservada; ao terminar o prazo, a validação de acesso já existente impede novas gravações, mantendo consulta e histórico. A tela indica renovação cancelada e mostra a data paga. Nenhuma rotina precisa excluir a licença para encerrar o acesso.

`current_paid_period` considera somente pagamentos canônicos confirmados, elegíveis, sem estorno e vinculados ao mesmo cliente e contrato no ambiente correto. Períodos antecipados só são aproveitados quando formam cobertura contínua a partir de um período atualmente válido. Uma fatura futura isolada ou um valor de validade preenchido manualmente não comprovam pagamento.

Ao cancelar, o servidor suspende a assinatura e encerra apenas renovações ainda não pagas a partir do fim do período coberto. As cobranças pagas não são removidas nem estornadas. O histórico local permanece registrado. A busca é limitada, valida contrato, cliente, vencimento e estado, e consulta novamente cada cobrança antes de cancelá-la. Caso um recebimento concorra com a operação, o registro pago removido é restaurado, sem estorno ou novo pagamento. Casos ambíguos ficam em revisão.

Ao reativar dentro da cobertura, o acesso é restabelecido imediatamente e a retomada no Asaas é enfileirada com vencimento no fim do período pago, sempre numa data futura. A rotina não altera preços nem faturas já emitidas durante a retomada. Falha da retomada fica explícita na fila; não desfaz a cobertura paga. Alterações de adicionais ficam bloqueadas enquanto a renovação está cancelada.

## Aplicação real e preservação

A solicitação de reativação já registrada pelo titular foi concluída aproveitando o pagamento de R$ 300. A licença está ativa; a retomada da assinatura foi processada com próxima renovação em **03/01/2027**. O servidor continua registrando um único pagamento. Não foi criado checkout nem pagamento adicional.

O ponto anterior contém as definições das funções e os registros completos das 30 tabelas de licenciamento, incluindo o pagamento recém-confirmado, em pasta privada protegida. Referência local: `checks.local/licensing-local/latest-paid-period-policy.local.json`. As definições anteriores adicionais e os pacotes dos endpoints também foram guardados antes de cada publicação. Os dados agrícolas, os pagamentos canônicos e os pedidos existentes foram comparados e preservados. Somente a licença cuja reativação já havia sido solicitada pelo titular foi ajustada para aproveitar a cobertura.

A main e o site principal não foram substituídos. Os endereços anteriores continuam autorizados por listas explícitas, junto aos aplicativos nativos, sem wildcard de domínios. As regras de acesso e cobrança são aplicadas no servidor a todos os clientes; a nova apresentação dos botões está nesta versão web. Os instaladores Windows/APK anteriores não foram recompilados nesta alteração.

## Verificação e reversão

O ensaio PostgreSQL usou nova cópia sem rede, sem portas e sem alteração da base de origem. Cobriu cancelamento mantendo acesso, retomada imediata, replay, autorização, fim da validade, estorno, cobertura antecipada contínua e limite das faturas futuras. As transações de teste foram revertidas e os registros antigos conferidos, descontando apenas a nova coluna de controle.

Testes de navegador verificaram que reativação dentro do período não abre checkout e que período vencido oferece novo pagamento. A versão publicada teve arquivos, login móvel e recuperação de senha conferidos sem envio real de email. Testes do worker cobrem idempotência da retomada, data futura, preço/contrato divergente, recebimento simultâneo e processamento atrasado da renovação.

A checagem final passou com 108 testes unitários, além do ensaio SQL e dos testes de interface. Se o valor da assinatura no provedor divergir do plano vigente durante a reativação, a renovação vai para revisão em vez de retomar por outro preço; o acesso já pago permanece preservado.

Uma reversão deve usar as definições e pacotes anteriores e preservar os registros novos. Não restaurar integralmente o banco sobre lançamentos mais recentes, não remover pagamentos e não limpar as filas dos dispositivos. A coluna nova pode permanecer para preservar evidência. Jobs `resume` exigem worker compatível; não restaurar um worker antigo enquanto houver jobs desse tipo pendentes.

Referências: [suspensão e retomada no Asaas](https://docs.asaas.com/reference/atualizar-assinatura-existente), [consulta das cobranças](https://docs.asaas.com/reference/listar-cobrancas), [cancelamento individual de cobrança](https://docs.asaas.com/reference/excluir-cobranca).
