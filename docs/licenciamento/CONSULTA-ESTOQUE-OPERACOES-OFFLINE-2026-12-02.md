# Consulta offline de estoque e operações

Em 02/12/2026, o usuário confirmou o teste Android e pediu manter a consulta de estoque e operações já carregados, sem conexão.

Os dados dessas seções já são mantidos pelo AppContext no cache local, separado por usuário e fazenda. O bloqueio estava nas permissões da autorização offline assinada, que não concedia leitura desses módulos.

A emissão agora permite `inventory.read` e `operations.read` para proprietário, administrador, responsável por aplicação e consultor. Monitor de campo continua sem essas permissões. As permissões de escrita não mudaram: operações e estoque exigem conexão. Nenhuma baixa de estoque é efetuada por consultar dados offline ou salvar uma recomendação.

Foram atualizados a função PostgreSQL `licensing.operational_offline_authorization` e somente o endpoint `offline-authorization`. Nenhuma tabela, RLS, chave ou licença foi modificada. A função anterior e o SQL de retorno foram guardados em `checks.local/licensing-local/offline-read-2026-12-02`, fora do Git. O ensaio foi revertido; a aplicação definitiva comparou os hashes de todos os registros na mesma transação e confirmou preservação. A definição publicada foi conferida por SHA256 e o preflight do Android respondeu corretamente.

Validação automatizada: oito testes de assinatura, escopo, expiração, isolamento e permissões aprovados; TypeScript sem erros. Os testes adicionais confirmam leitura para os quatro cargos permitidos, rejeição de escrita offline em ambos os módulos e rejeição de leitura para monitor de campo.

## Atualização no aparelho

Não é necessário reinstalar o APK: conectar à internet, abrir Membros e licença e atualizar as permissões para obter nova autorização assinada. Carregar estoque e operações da safra desejada; depois testar fechar e reabrir sem conexão. Autorizações antigas não ganham permissões por edição local e precisam ser renovadas pelo servidor.

Os números apresentados offline correspondem ao último carregamento neste aparelho. Novos movimentos feitos por outras pessoas aparecem após reconectar e atualizar. A consulta offline deve ser validada pelo usuário no celular. A main e o site principal permanecem inalterados.
