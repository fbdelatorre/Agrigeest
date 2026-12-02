# Validação offline automatizada — 02/12/2026

O usuário pediu reduzir rodadas manuais. Foi reunida uma validação automática do ciclo offline e das regras de estoque, contas, permissões e aparelhos, usando exclusivamente dados fictícios.

## Execução

`node scripts/validate-offline-release.mjs --isolated-only`

Atalho no package.json: `npm run test:offline:licensed`. O navegador de teste usa o Edge instalado e o Playwright já disponível em `checks.local/node_modules`. Os relatórios ficam em `checks.local/licensing-local`, fora do Git.

O comando executa testes PostgreSQL em PGlite e a aplicação React compilada com configuração comercial fictícia. Uma chave de assinatura temporária é gerada para cada execução. As requisições são interceptadas: apenas o projeto Supabase fictício é aceito, sem consulta ou escrita no banco real. Os arquivos estáticos são fornecidos localmente, simulando os arquivos embarcados no aplicativo nativo; não é um teste de service worker.

## Cenários aprovados

- Consulta offline do estoque e das operações já carregados.
- Gravação offline de monitoramento, recomendação e chuva, na fazenda, safra e área corretas.
- Falha de armazenamento: mensagem de erro, formulário preservado e nova tentativa sem duplicação.
- Fechamento e reabertura de página com persistência em IndexedDB real e manutenção dos mesmos IDs.
- Bloqueio de permissão ao reconectar: nenhum envio, registros preservados e destacados como não enviados.
- Regularização de acesso, resposta perdida após gravação no servidor simulado, reenvio do mesmo ID e confirmação por recibo.
- Envio do monitoramento antes da recomendação dependente; nova abertura não envia novamente registros confirmados.
- Chuva em conflito com outra leitura permanece bloqueada e não é tratada como confirmação do próprio registro.
- Pendências restritas ao autor; trocar de conta não as remove nem as expõe à outra conta.
- Recomendação sem desconto de estoque. No teste PostgreSQL, a execução desconta uma única vez; nova execução é rejeitada; cancelamentos repetidos devolvem o estoque uma única vez.
- Regressões existentes de edição/exclusão, conflitos de escrita, custos, talhões por safra, licença, assinatura offline, cotas e aprovação de aparelhos apenas pelo proprietário.

## Resultado e limites

A rodada consolidada passou. Não foi necessário modificar o código operacional ou publicar novo APK nesta etapa. Não houve acesso ao banco de produção, alteração de RLS, movimentação de estoque real, migração ou modificação da main.

O teste de interface automatiza o código usado pelo aplicativo e o armazenamento IndexedDB do navegador. Não executa o plugin SQLite dentro de um Android físico nem valida interrupção do processo pelo sistema operacional. A compilação e inspeção do APK e a confirmação de uso pelo usuário são evidências separadas. Uma conferência final no aparelho continua necessária antes de distribuição ampla, sem repetir manualmente cada cenário já automatizado.

O Windows permanece sujeito ao bloqueio de assinatura já informado. Nenhuma configuração de proteção foi alterada. As integrações comerciais e a liberação geral não são autorizadas pelos resultados desses testes.
