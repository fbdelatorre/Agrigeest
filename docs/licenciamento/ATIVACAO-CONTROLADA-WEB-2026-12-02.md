# Ativação controlada do Grupo Delatorre — piloto WEB

Cliente de piloto preparado: https://6b0ff80e9239d2e237d65021--agrigeest.netlify.app

## Escopo e condição atual

O usuário autorizou avançar nas etapas que não precisem de teste manual. Foram concluídas a preparação do cliente de piloto, a atualização desativada do emissor e o ensaio dos scripts exatos de ativação/retorno. A execução real aguarda confirmação da janela sem lançamentos e da cortesia proposta de 30 dias. Não inferir essa confirmação de silêncio ou do tempo decorrido.

O cliente publicado é o release comercial com permissões efetivas, em draft separado. Sem ativação, o servidor continua bloqueando o acesso operacional. Depois da liberação, apenas as permissões/licença/aparelho poderão liberar escrita; este cliente não usa o bloqueio artificial do preview anterior. Main e deploy principal não foram substituídos. As demais fazendas não serão matriculadas por inferência.

Durante o piloto, o Grupo Delatorre deverá usar esse cliente para os testes autorizados. A aplicação da RLS faz versões antigas da fazenda perderem escrita até autorizar a instalação correspondente. Por isso a janela é necessária antes da mudança. Pendências de outros endereços/aplicativos não são copiadas ou apagadas; permanecem na origem. A validação positiva deste piloto não autoriza automaticamente o rollout nativo ou o merge da main.

## Alterações preparadas

- Chave própria `AGRIGEST_HOSTED_OFFLINE_ENABLED` permite habilitar apenas o emissor offline. A chave geral, cobrança e convites continuam desligados.
- O emissor permite no máximo um permalink HTTPS exato de piloto, configurado no servidor, além das origens oficiais existentes. Outro permalink e domínio externo continuam recusados. Headers do SDK foram incluídos no preflight.
- Foi publicada somente a atualização de `offline-authorization`, ainda bloqueada. Todas as demais funções e todos os segredos foram comparados e preservados. Nenhum token foi emitido.
- Mensagem de Membros e licença distingue o piloto local do ambiente real, sem informar incorretamente que alterações comerciais pertencem somente a uma cópia local.
- Backup atualizado completo, restauração das 98 tabelas e conferência dos 91 blocos COPY foram aprovados antes do ensaio.

## Scripts exatos e evidências

`prepare-controlled-activation.mjs --prepare-only` gera SQL privado fixado ao projeto, fazenda, titular confirmado, gestor com MFA e identidades dos três administradores. A licença deve continuar pendente, sem adicionais/valor, ambiente de produção fixado, controles desligados e sem aparelhos previamente autorizados. Alteração dessas condições aborta a preparação/ativação.

O SQL propõe cortesia de 30 dias e habilita acesso/offline somente no vínculo do Grupo Delatorre; cobrança permanece desligada. O registro de homologação é identificado como piloto WEB controlado, com auditoria de manutenção autorizada e `native_rollout_approved=false`; não significa aprovação de todos os clientes nativos ou do produto comercial completo. Os quatro marcadores de evidência no registro de publicação pertencem a esse identificador específico e só seriam gravados na transação real autorizada, nunca como aprovação geral anterior ao piloto.

O retorno restaura status, condição de cortesia e validade lidos previamente, desativa controles, revoga os aparelhos novos e recusa pedidos pendentes da licença. Preserva histórico e todos os registros públicos; não restaura dump inteiro sobre lançamentos posteriores. Ambos os scripts capturam hashes públicos antes e depois e abortam se houver mudança inesperada durante a execução.

`rehearse-activation-devices-isolated.mjs --isolated-only --prepared-rollout` conferiu os arquivos por hash e executou seus corpos exatos na restauração sem rede. Uma falha deliberada reverteu integralmente a ativação. O ensaio normal registrou aparelho, inseriu monitoramento após ativação e aplicou o retorno, mantendo esse registro exatamente igual. O ROLLBACK final deixou a cópia e sua origem com todos os dados e controles iguais aos originais.

A RPC offline da cópia concedeu no máximo sete dias, com operações/estoque sem escrita offline. Encurtar a validade da licença para dois dias limitou a autorização a esse prazo. A assinatura e o contrato HTTP do emissor foram testados com chaves fictícias; a emissão real continua dependendo da sessão/aparelho do proprietário após a janela.

Nove testes de função/gate/offline passaram, incluindo capacidade independente, origem exata e preflight. TypeScript e o ensaio de atualização do service worker/fila passaram com o release recompilado. O login publicado abriu em desktop/celular sem envio de formulários.

## Execução e confirmação pendentes

`execute-controlled-activation.mjs --activate` exige confirmação explícita recente da janela e do prazo, vinculada ao identificador exato desse piloto, em arquivo privado. Revalida backup recente, estrutura, registros públicos, hashes do SQL e ausência de lançamentos em execução. Não encerra conexões nem repete SQL cegamente.

Depois do commit, habilitaria somente os dois flags offline e o portal exato. Confere acesso/offline no banco, recusa de JWT inválido e manutenção dos cinco endpoints de pagamento/convite em 503. Se uma falha ocorrer após a ativação desta tentativa, executa retorno dirigido; um comando duplicado recusado não desfaz um piloto previamente ativo. Se houver timeout de resultado incerto, consulta o evento do piloto antes de decidir pelo retorno, sem reenviar a ativação.

Índices privados: `latest-controlled-activation.local.json`, `latest-controlled-client.local.json`, `latest-held-offline-update.local.json`. Não enviar relatórios, dumps ou credenciais ao Git. O arquivo de confirmação da janela não foi criado automaticamente.

Após a ativação autorizada, ainda será necessária uma ação do proprietário: entrar no cliente de piloto, abrir Membros e licença, autorizar sua instalação e atualizar permissões para obter a concessão assinada real. Código de autenticador, senha e segredo de aparelho nunca devem ser enviados pelo chat. Então será conferido o aviso offline e a abertura sem rede. Os passos técnicos sem dependência manual seguirão automaticamente.

Ponto de código anterior: `agrigest-antes-ativacao-controlada-2026-12-02`. A licença real continua pendente até a confirmação da janela. Nenhum instalador ou ajuste do bloqueio de segurança do Windows foi feito.
