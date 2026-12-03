# Convites operacionais — 03/12/2026

O usuário informou que ainda não consegue fornecer a chave Asaas de produção e pediu avançar nas etapas independentes. A cobrança permaneceu desligada. Foram concluídos o portal de cadastro/aceite e o transporte de convites para o cliente operacional e o Android.

## Entrega

Portal: https://6b115002b183b40cf149cca2--agrigeest.netlify.app/convite . O usuário normalmente chega a ele pelo link recebido por email; abrir o endereço sozinho não atribui fazenda ou função.

O cliente agrícola continua em https://6b0ff80e9239d2e237d65021--agrigeest.netlify.app e o APK instalado foi preservado. Não houve substituição do site principal ou da main.

Em Membros e licença, o proprietário pode enviar os convites permitidos pelas regras e vagas da licença. A função canônica do servidor continua verificando titularidade, capacidade, destinatário, papéis e delegações. Nenhum membro foi convidado, desligado ou teve sua função alterada pelo agente.

Para conta nova, o link abre o cadastro com email, empresa e função derivados do convite. A senha aceita oito caracteres com letras e números. O perfil de acesso não é gravado como uma permissão em metadados fornecidos pelo usuário: é atribuído pelo servidor após confirmação da conta e aceite. Conta existente entra e aceita o vínculo. O encerramento de um vínculo não exclui a conta.

O portal não fornece operações agrícolas nem acesso ao gestor administrativo. Depois do aceite, o usuário pode retornar ao aplicativo existente, entrar e solicitar a autorização da instalação ao proprietário.

## Correções e publicação

- A origem do Android estava ausente da lista CORS. Foram incluídas as origens nativas exatas usadas pelos aplicativos.
- O envio pelo permalink do cliente agrícola foi fixado por `AGRIGEST_LICENSE_INVITATION_CALLER_PORTAL`. Outros previews e domínios arbitrários continuam recusados.
- Foi publicado portal próprio para impedir que o retorno do cadastro dependa da versão antiga do site principal. Somente os retornos exatos de login, recuperação e convite desse endereço foram acrescentados à lista do Auth. Os anteriores e os demais parâmetros foram preservados.
- Somente `team-invite` foi atualizado. As chaves Resend, HMAC dos convites, assinatura offline e demais credenciais não foram rotacionadas.
- Os controles de convite e email foram habilitados separadamente. O controle geral e os quatro endpoints Asaas continuam bloqueados; `billing_enabled` foi conferido como falso em somente leitura.

Ao publicar segredos, o Supabase atualizou números de versão/metadados de outras funções. A conferência comparou os hashes do conteúdo dos segredos e o código/configuração das funções, desconsiderando somente versão e horário de atualização; esses conteúdos permaneceram iguais. Duas verificações iniciais conservadoras interromperam a habilitação por causa desses metadados, mantendo o envio bloqueado até concluir a comparação correta.

## Evidências

Doze testes automatizados aprovaram transporte, origem, idempotência, falha recuperável de email, conta verificada, senha e isolamento de equipes/delegações. Um teste de navegador com servidor e identidade fictícios percorreu cadastro preenchido, confirmação simulada, login, aceite único e retorno ao aplicativo, sem requisições a contas reais.

A verificação publicada conferiu os assets por SHA256 e abriu o formulário anônimo sem erros JavaScript. O endpoint real passou nos preflights de Android, cliente e portal; recusou JWT inválido e origem externa. Os quatro endpoints de cobrança responderam 503 e o banco confirmou cobrança desligada.

Nenhum email real foi enviado e nenhum convite ou cadastro real foi criado pelo agente. A entrega de um novo email ao destinatário não foi simulada como prova de entrega real: o teste usa respostas fictícias do provedor, além da configuração Resend já existente.

Estado e relatórios privados: `checks.local/licensing-local/latest-team-portal.local.json`. Scripts de preparação, publicação e conferência: `prepare-team-portal.mjs`, `publish-operational-team-mail.mjs` e `verify-operational-team-mail.mjs`.

## Retorno e continuidade

Código anterior: tag `agrigest-antes-convites-operacionais-2026-12-03`. A fonte anterior da função está em `edge-before` dentro da pasta privada desta etapa. Para suspender novos envios, desativar somente `AGRIGEST_HOSTED_TEAM_INVITES_ENABLED`, preservando contas, convites e histórico. Não restaurar um dump inteiro sobre registros posteriores.

Cobrança de produção aguarda a chave e os preços definidos pelo titular. A confirmação de titularidade das outras fazendas continua necessária antes de ampliar a ativação agrícola. A identificação e os dados locais das instalações anteriores não foram transferidos nem apagados. O bloqueio do instalador Windows por assinatura não foi contornado.
