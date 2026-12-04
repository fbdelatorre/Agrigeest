# Estoque por produto — 04/12/2026

## Regras

O saldo é `products.quantity_in_stock`. Os lotes são registros opcionais de validade e não participam do cálculo de operações, entradas, ajustes ou estornos. A implantação não soma os lotes ao saldo existente, pois esse saldo já os incluía. Os sete produtos com divergências antigas mantêm expressamente o total informado, conforme solicitado pelo proprietário.

Nenhuma operação, movimento ou lote existente é excluído ou reescrito pela migração. As quantidades antigas dos lotes permanecem guardadas para histórico e restauração, sem efeito nos cálculos ou exibição de saldo.

Operações novas descontam a quantidade do saldo total. Ao editar, o sistema estorna o consumo anterior e registra o consumo revisado na mesma transação. O razão preserva os movimentos históricos e vincula seus estornos; não duplica a devolução após repetição da requisição.

Excluir um produto na interface o arquiva, mantendo seu saldo e referências. Ele desaparece do estoque e das escolhas para novas operações. Se ainda houver saldo, há confirmação explícita. Uma operação anterior pode continuar sendo editada ou cancelada. Uma devolução faz o produto reaparecer; caso volte a zero, ele fica arquivado novamente. Entrada manual em produto arquivado o reativa intencionalmente.

Nomes novos são comparados sem distinção de maiúsculas e espaços repetidos, dentro da mesma fazenda. O servidor impede novos cadastros duplicados, inclusive em chamadas simultâneas. A interface oferece adicionar quantidade ao produto existente, preservando unidade, preço, metadados e histórico. Duplicatas antigas não são mescladas automaticamente: o usuário escolhe a qual produto adicionar.

Lotes e validades podem ser cadastrados, editados e excluídos da exibição sem alterar estoque ou operações. A exclusão arquiva o registro para preservar os vínculos históricos. Alertas de vencimento continuam ativos.

Em Configurações, “Controlar saldo e avisar sobre estoque baixo” é uma preferência da fazenda, sincronizada com os usuários e guardada para consulta offline. Por padrão permanece ativada. Ao desativar, operações podem produzir saldo negativo e os alertas de estoque baixo são ocultados. Os alertas de validade permanecem. As permissões de escrita e a licença são conferidas no servidor em qualquer modo.

## Segurança e verificação

- Migração `20261204120000_total_product_stock.sql` publicada em transação única, com cópia das funções anteriores e comparação dos registros antes/depois.
- Novas gravações têm recibos por requisição, vínculo com autor/fazenda, bloqueios concorrentes, validação de valores e conflitos de revisão.
- Preferências têm RLS e nenhuma escrita direta pelo cliente; as alterações passam pela autorização operacional de estoque.
- Ensaio PostgreSQL sem rede aprovou a migração e a preservação dos dados. Teste funcional com banco isolado cobre saldo total, arquivos históricos, estornos, vencimentos, duplicatas, rejeição de saldo insuficiente, preferência de saldo negativo e isolamento entre fazendas.
- Navegador com componentes reais e dados fictícios: computador/celular, duplicatas, edição sem lote, controle opcional, aviso de vencimento independente, edição/exclusão de validade e confirmação de arquivamento.

## Restauração

Tag `agrigest-antes-estoque-total-2026-12-04`; bundle privado em `checks.local/restorepoints/agrigest-antes-estoque-total-2026-12-04.bundle`.

O ponteiro privado `checks.local/licensing-local/latest-total-stock.local.json` identifica a cópia anterior do banco, as funções, a evidência do ensaio e a publicação. Foi criado também um registro em `public.write_schema_restore_points` com o rótulo `antes-estoque-total-2026-12-04`.

Não restaurar indiscriminadamente o banco completo após novos lançamentos. Uma reversão precisa preservar movimentos e operações feitos depois desta mudança e considerar que novos saldos podem ser negativos quando o controle estiver desativado.

Fonte compartilhada preparada para Windows/Android 0.2.4, mantendo os identificadores existentes. Instalar uma atualização sem desinstalar ou limpar dados é necessário para preservar o armazenamento e as pendências da instalação.
