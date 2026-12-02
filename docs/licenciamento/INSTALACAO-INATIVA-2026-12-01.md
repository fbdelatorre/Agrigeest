# Instalação inativa — execução controlada

## Proteções preparadas e ensaiadas

O usuário autorizou a próxima etapa de instalação desativada no Supabase real. O inventário remoto somente leitura confirmou 69 tabelas e a estrutura anterior à instalação. O pacote foi vinculado ao backup restaurado e ao hash do SQL já ensaiado.

O script `scripts/publish-inactive-licensing.mjs` possui os modos explícitos `--rehearse-only` e `--install-inactive`. Ele exige pacote aprovado no ensaio isolado, backup completo com restauração e valores conferidos, projeto correspondente e captura com menos de 24 horas. Antes de publicar, compara esquema e registros com a captura; mudanças exigem atualizar o pacote/backup.

A instalação usa uma única transação. Bloqueia as tabelas públicas durante a conferência e a instalação, captura seus hashes e contagens e aborta se os registros existentes mudarem. Antes do COMMIT, verifica que ambiente/projeto comerciais continuam sem configuração, que aplicação das licenças, cobrança e emissão offline permanecem desligadas e que nenhuma homologação foi marcada como aprovada. Não executa o arquivo de ativação.

O ensaio final ocorreu em outra base nova no contêiner sem rede/portas. Uma falha deliberada reverteu toda a instalação; a execução normal preservou todos os registros das 69 tabelas originais. Nenhum SQL desse ensaio foi enviado à nuvem.

## Tentativas remotas e bloqueio operacional

A primeira tentativa foi cancelada pelo PostgreSQL devido a deadlock entre `products` e `product_lots`. A consulta posterior confirmou que o schema `licensing` não existia: a instalação foi revertida. Não foram encerradas conexões.

A proteção foi ajustada para adquirir os bloqueios necessários de imediato com `ACCESS EXCLUSIVE ... NOWAIT`, evitando esperar por tabelas em uso ou tentar promover bloqueios depois. A versão ajustada também passou no ensaio isolado. A tentativa seguinte abortou imediatamente porque `product_lots` estava ocupada.

Foi acrescentada uma consulta de disponibilidade que lê somente catálogos antes de tentar a instalação. Ela identificou chamadas PostgREST em andamento envolvendo perfis, recibos de escrita e estoque. A terceira execução interrompeu-se nessa conferência antes de enviar SQL de instalação. As chamadas ativas não foram canceladas e não houve ativação ou merge na main.

Foi solicitado ao usuário salvar lançamentos em andamento e fechar temporariamente as instâncias do aplicativo de produção para uma janela curta. A instalação permanece pendente desse estado externo. Não repetir em laço, não terminar sessões e não desabilitar as proteções para contornar o bloqueio. Antes de uma nova tentativa, usar o mesmo script para refazer as conferências; se houver dados diferentes ou backup antigo, atualizar a captura e o ensaio.

Os relatórios privados de cada tentativa são preservados em diretórios separados sob o backup protegido. O índice `checks.local/licensing-local/latest-inactive-installation.local.json` aponta para o resultado mais recente. Diagnósticos contêm detalhes privados e não devem ser enviados ao Git.

## Conclusão após fechamento do aplicativo

O usuário confirmou que fechou as instâncias. Uma primeira conferência ainda encontrou um bloqueio transitório; a leitura seguinte mostrou que já havia terminado. A checagem foi ajustada para consultar somente tabelas e repetir no máximo três leituras de disponibilidade, sem repetir automaticamente o SQL de instalação. NOWAIT continua sendo a proteção final contra uma nova ocupação entre a leitura e a execução.

A instalação foi concluída no projeto real. A transação confirmou a preservação dos registros públicos existentes antes do COMMIT. A consulta posterior confirmou ambiente/projeto comerciais sem configuração e controles operacionais, de cobrança, emissão offline e aplicação das licenças desativados. Não houve publicação de função Edge, atualização de cliente ou merge na main nesta etapa.

`scripts/verify-inactive-licensing.mjs --read-only` também passou. Verificou RLS nas novas tabelas, ausência de acesso dos papéis públicos ao schema privado, homologações ainda não aprovadas, titular/equipe preservados, ausência de pagamentos e ausência de gestores comerciais ativados. A licença inicial permanece pendente.

O acesso legado foi conferido usando a identidade do proprietário no papel `authenticated`: mapa e estoque com as contagens esperadas e ausência de áreas de outras fazendas. O papel restrito de leitura da API não permite trocar de papel. Por isso somente esse teste utiliza a identidade administrativa da API dentro de uma transação explícita `BEGIN READ ONLY`, com mudanças de papel e claims locais à transação. O resultado confirma `transaction_read_only=on` e `current_user=authenticated`. Não são criadas sessões nem alterados registros ou permissões por essa conferência.

O relatório `post-install-verification.json` fica no diretório privado da instalação bem-sucedida. O usuário pode reabrir o aplicativo. A próxima etapa é publicar e homologar as funções hospedadas e seus segredos, mantendo o controle comercial desligado até a validação dos clientes, dos emails de autenticação/convite, dos pagamentos e do retorno operacional.
