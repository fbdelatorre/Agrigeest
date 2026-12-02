# Ensaio de ativação, aparelhos e retorno

## Ambiente e origem

O usuário confirmou o teste manual do aplicativo completo em consulta e autorizou a próxima etapa: ensaiar ativação/aparelhos e retorno antes de qualquer ativação real. Foi gerado um backup atualizado do Supabase, complementado com metadados e restaurado em contêiner sem rede nem portas expostas. Foram conferidas 98 tabelas, RLS, funções, privilégios, chaves estrangeiras e valores de 91 blocos COPY, incluindo geometria e autenticação.

`scripts/rehearse-activation-devices-isolated.mjs --isolated-only` exige essa restauração verificada e recente. Clona-a em outra base com nome restrito `agrigest_activation_test_<12hex>`, salva dump anterior e recusa rede/portas. Não aceita destino remoto, não chama provedores nem substitui o piloto. O SQL também verifica o nome da base antes de qualquer alteração.

## Cenários aprovados

- Falha deliberada no meio da ativação reverteu a configuração e o vínculo da fazenda; estrutura e dados completos continuaram iguais.
- O ensaio ativou somente na cópia o controle operacional, o vínculo do Grupo Delatorre e uma cortesia fictícia de sete dias. A aprovação local de produção é uma fixture do teste: não representa aprovação do ambiente real. Cobrança e emissão offline permaneceram desligadas.
- O proprietário leu a fazenda, mas não pôde inserir monitoramento sem aparelho autorizado. A recusa ocorreu na RLS, além da consulta de permissões.
- Os três administradores originais precisaram solicitar aparelhos. Não puderam autorizar a própria instalação nem aprovar pedidos. O proprietário aprovou; repetir a aprovação retornou a mesma autorização.
- Proprietário e três administradores tiveram acesso de escrita após autorização. Segredo incorreto foi recusado; a lista identificou o usuário de cada aparelho.
- Quatro instalações da equipe mais duas do proprietário ocuparam seis vagas. A sétima instalação foi recusada.
- Conta de outra fazenda não leu as áreas do Grupo Delatorre nem a lista de aparelhos. As contas da fazenda não visualizaram áreas/estoques externos pelo contexto selecionado.
- Revogar um aparelho retirou escrita, mantendo a consulta do membro. Sessão vencida também foi recusada.
- Uma inserção real de monitoramento foi executada na cópia depois da ativação. A licença foi vencida e a escrita bloqueada, preservando a consulta ao registro.
- O retorno dirigido restaurou os flags e o `enforce` anteriores, devolveu a licença ao estado anterior e revogou as instalações fictícias. Não restaurou um dump sobre os dados posteriores. O monitoramento novo continuou exatamente igual e o proprietário recuperou o caminho legado.
- Ao final, o ROLLBACK do ensaio removeu todos os artefatos fictícios. Os hashes de todas as tabelas e da segurança na base de teste e na restauração de origem continuaram iguais ao snapshot inicial. O contêiner foi parado.

As sessões e instalações usadas foram fictícias, criadas apenas na transação isolada. Os usuários existentes não tiveram função alterada. Não foram enviadas cobranças, convites ou autorizações reais. QR codes e códigos MFA reais não foram manipulados: o teste usou o fator já verificado na cópia para conferir o papel administrativo em uma sessão fictícia.

## Evidências e limites

Relatório privado: `checks.local/licensing-local/latest-activation-devices-rehearsal.local.json`, com apontamento para o backup/dump, hash do SQL, resultado e logs privados. Não enviar esses arquivos ao Git. O resultado distingue `passed=true` de `productionActivationApproved=false`.

O retorno foi exercitado dentro da transação de teste, com registro posterior à ativação preservado antes do ROLLBACK final. Isso não é uma restauração integral sobre produção nem comprova o comportamento de todos os clientes durante uma mudança real. A emissão da autorização offline comercial de sete dias, a atualização das instalações existentes e a revalidação das filas reais ainda precisam de validação própria. Os testes anteriores de offline com dados simulados permanecem evidência separada.

Não foram marcados como aprovados os controles de publicação reais. Main, site principal, licença real e aplicação das restrições não foram ativados nesta etapa. O teste não depende de instalar nada no computador do usuário e não gera um novo instalador.

A conferência remota final de somente leitura passou: licença real pendente, titular e três administradores preservados, controles desligados e dados públicos iguais à captura atualizada. A pré-condição do ensaio também exige ausência de aparelhos previamente autorizados na licença inicial, para que a revogação do retorno alcance somente as instalações fictícias do teste.

## Continuidade

Antes de ativar o Grupo Delatorre, preparar o cliente com licenciamento efetivo e o plano de transição das instalações/filas, incluindo o retorno dirigido. O preview atual é de consulta pelo caminho legado; ele não deve ser apresentado como cliente comercial já homologado. Confirmar os demais pré-requisitos de publicação separadamente. Uma aprovação do ensaio isolado não habilita cobrança automática nem aprova a publicação comercial completa.

Ponto de código anterior: `agrigest-antes-ensaio-ativacao-2026-12-02`. Os backups anteriores, a restauração fonte e o piloto são preservados. Não houve mutação remota a desfazer.
