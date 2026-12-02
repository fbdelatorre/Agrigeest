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

## Ativação real autorizada e concluída

O usuário respondeu **“pode fazer a ativação real”** após a apresentação do piloto e da cortesia de 30 dias. Essa autorização foi registrada literalmente. Não foi registrado que os aplicativos estivessem fechados: `allGroupAppsClosed=false`. A janela foi garantida tecnicamente por bloqueios **SHARE NOWAIT** das tabelas públicas dentro da transação, além da recusa de lançamentos ativos. Leitores continuam permitidos; se um escritor ocupa a janela, a ativação aborta em vez de encerrar conexões. O SQL com essa proteção foi reensaiado integralmente antes da execução real, incluindo falha/retorno e prazo offline.

A execução real passou: licença do Grupo Delatorre ativa com cortesia de 30 dias, aplicação das restrições somente no vínculo dessa fazenda e capacidade offline habilitada. A chave geral dos serviços comerciais, pagamentos e convites continuam desligados. O preflight do endereço exato do piloto passou, JWT inválido foi recusado e os cinco endpoints de pagamento/convite continuaram em 503. Não houve retorno automático, pois a ativação e as conferências passaram.

`verify-controlled-activation-data.mjs --read-only` confirmou hashes iguais para todos os registros públicos/agrícolas e financeiros e para as definições de segurança. A consulta como proprietário, em **BEGIN READ ONLY**, confirmou função owner, licença ativa, seis vagas e leitura das áreas. Com zero aparelhos autorizados, escrita de monitoramento permaneceu bloqueada como esperado. Nenhum aparelho, sessão de teste ou autorização offline positiva foi criado por essa conferência.

Main e deploy principal permaneceram inalterados. As versões antigas do Grupo Delatorre agora dependem das novas permissões no servidor para gravar; o teste de aprovação deverá ocorrer no cliente de piloto publicado. Pendências nas origens antigas permanecem preservadas e não migram automaticamente para o novo endereço.

A próxima dependência manual é o proprietário entrar no cliente, abrir **Membros e licença → Aparelhos autorizados**, clicar em **Autorizar esta instalação** e depois em **Atualizar permissões do aplicativo**. Só após essa ação será confirmada a emissão assinada real e a data de validade offline. A ativação do servidor está concluída; o teste positivo da concessão no aparelho ainda não foi declarado concluído.

## Teste do proprietário confirmado

O usuário respondeu **“teste feito ok”** às instruções de autorizar a instalação e conferir a validade offline. O relato foi registrado como confirmação manual, sem extrair token, QR code, senha ou prova do aparelho.

A consulta real `licensing.owner_devices` foi executada com identidade do proprietário dentro de **BEGIN READ ONLY**. Confirmou: licença ativa, uma de seis vagas ocupada, aparelho do proprietário com `owner_approved=true`, e contexto da sessão com escrita de monitoramento permitida. O RPC oficial aplica a checagem `device_was_approved` no servidor; a aprovação não foi inferida de mera existência de uma linha na tabela de aparelhos. Uma consulta simplificada anterior foi rejeitada pela revisão automática, e a conferência foi concluída pela alternativa autorizada, sem remover essa proteção.

Seguiram automaticamente as verificações independentes: 14 testes de configuração, aparelhos, aprovação exclusiva, vínculo de sessão/prova, isolamento, assinatura, expiração e limite offline passaram. O frontend nativo comercial também compilou, com chave somente pública. Não se trata de teste do executável instalado, da ponte SQLite ou do APK: nenhum instalador foi gerado nem esquema nativo ou bloqueio de segurança do Windows alterado.

O texto de aparelhos que ainda mencionava “piloto local” foi corrigido no código para distinguir o ambiente real. A correção pertence à próxima atualização: o endereço já aprovado não foi trocado por outro permalink, preservando a origem e a identificação da instalação cadastrada.

Foi criado automaticamente um novo backup do estado **pós-ativação e pós-aprovação**. As 98 tabelas foram restauradas sem rede e os valores de 91 blocos COPY conferidos, incluindo autenticação e precisão geográfica. O índice privado `latest-postactivation-restore-point.local.json` registra esse ponto. Ele preserva também o cadastro do aparelho no servidor; não substitui uma cópia das pendências e da identificação privada armazenadas no navegador/instalação de cada usuário. Main e deploy principal continuam preservados.
