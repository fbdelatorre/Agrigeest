# Cortesia pelo gestor: teste na organização fictícia

Preview: https://6b0fe8f9c989dd844d38b6f3--agrigeest.netlify.app

## Preparação

O titular confirmou o acesso real ao gestor com MFA e mostrou a consulta das duas licenças pendentes. Esta etapa habilita na interface somente a concessão e retirada de cortesia no cartão da organização fictícia, usando a rotina canônica existente `licensing.admin_set_license`. Não cria tabelas, políticas, funções ou exceções de licença no servidor. O Grupo Delatorre permanece em consulta nesse preview.

O build exige o relatório de ensaio isolado e fixa o identificador da licença fictícia. `rpc()` aceita no modo de consulta somente `grant_free` e `revoke_free` para esse identificador; outras ações continuam recusadas pelo cliente. Isso limita os controles da homologação, não substitui a segurança do banco: o gestor designado já tem o papel administrativo real protegido por MFA, e a rotina administrativa existente continua aplicando suas regras no servidor. Nenhuma permissão adicional foi concedida nesta etapa.

A tela preenche motivo e validade inicial de sete dias, permite ajuste antes da concessão, exige confirmação e mostra os eventos de concessão/retirada. A retirada preserva o histórico e deixa a licença fictícia cancelada. Essa alteração de estado é esperada e não exclui a organização, seus membros ou convites. Retirar cortesia não restaura automaticamente o estado pendente anterior.

## Evidências

- Novo backup completo de 98 tabelas, restauração sem rede e conferência de valores de 91 blocos COPY passaram. O backup inclui o estado real de autenticação após a confirmação manual de MFA.
- `rehearse-hosted-free-license.mjs --isolated-only` clonou a restauração e executou a rotina de concessão/retirada somente na licença fictícia. Outra conta e sessão sem MFA foram recusadas; validade passada foi recusada; repetir o mesmo pedido não duplicou evento; o histórico de ambas as ações foi preservado.
- O ensaio confirmou ausência de cobrança e que uma licença marcada ativa continua sem acesso agrícola enquanto os controles comerciais estiverem desligados. Ao final, rollback devolveu todos os dados ao estado do backup; estrutura e hashes completos foram conferidos.
- TypeScript e navegador passaram. O navegador simulou MFA, concessão, atualização, retirada e histórico; o cartão da outra fazenda permaneceu sem botões. Nenhuma mutação real foi enviada pelo teste automatizado.
- O preview foi publicado separadamente com `draft=true`, sem alterar o deploy principal. A conferência real de somente leitura confirmou preservação integral dos registros e da estrutura. Não foram ativadas licenças reais pelos scripts desta etapa.

## Teste manual

1. Abrir o preview, entrar com a conta administrativa já confirmada e usar o autenticador.
2. No cartão **HOMOLOGAÇÃO CONVITE — SEM ACESSO AGRÍCOLA**, conferir validade/motivo e clicar em **Conceder cortesia de teste**. Confirmar estado **Ativa** e evento **Cortesia concedida**.
3. Clicar em **Retirar cortesia de teste** e confirmar. Conferir estado **Cancelada** e os dois eventos no histórico.
4. Confirmar que Grupo Delatorre permanece pendente, sem ações nesta tela, e que não foi registrado pagamento.

O resultado manual ainda aguarda o titular; os ensaios não o substituem. Os controles agrícolas, convites, offline comercial, cobrança e aprovação de produção continuam desligados. Nenhuma credencial Asaas de produção foi configurada nesta etapa.

## Restauração

Código anterior na tag `agrigest-antes-cortesia-hospedada-2026-12-02`. Backup pré-teste registrado no estado privado `latest-hosted-free-test.local.json`. O preview anterior do gestor continua disponível e não oferece mutações. Voltar ao preview/código anterior não desfaz uma cortesia já concedida: usar a retirada explícita e preservar o histórico. Não restaurar o banco inteiro sobre lançamentos posteriores. Main e arquivos de usuários não foram alterados.
