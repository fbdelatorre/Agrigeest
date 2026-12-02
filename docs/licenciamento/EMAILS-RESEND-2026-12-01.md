# Emails pelo Resend

O usuário confirmou a configuração do SMTP no Supabase em 01/12/2026. O domínio exibido no Resend está verificado. A entrega de um email de autenticação ainda precisa ser confirmada; configurar SMTP não publica o módulo de licenças nem ativa seus convites.

## Convites da equipe

O transporte comercial foi preparado na branch de teste. O piloto continua usando exclusivamente a caixa local. Nenhuma tabela, política, conta, lançamento ou configuração remota foi alterada nesta etapa. Nenhum email foi enviado pelos testes automatizados.

O endpoint comercial exige projeto Supabase correspondente a `AGRIGEST_PROJECT_REF`, `AGRIGEST_TEAM_MAIL_ENABLED=true`, `RESEND_API_KEY`, `TEAM_MAIL_FROM` e `TEAM_INVITE_SECRET` forte. Todos são parâmetros exclusivos do servidor; a chave não deve entrar em variáveis VITE, Git ou mensagens de chat. Os exemplos mantêm o envio comercial desativado.

O remetente deve pertencer ao domínio verificado `xn--dzsoluoesagricolas-dvb.com.br`. O destino do convite permanece `https://agrigeest.netlify.app/convite`. A identidade da instalação e os dados offline não mudam de origem nesta etapa.

O servidor autentica o remetente e usa a RPC de convite com seu JWT para conferir função e fazendas. O endereço destinatário vem do resultado autorizado pelo banco. Novos usuários recebem a opção de cadastro; contas existentes recebem o acesso para aceitar o convite. O token fica no fragmento do link, fora dos parâmetros enviados ao servidor web.

O Resend recebe uma chave de idempotência vinculada ao convite. A proteção do provedor vale por 24 horas; o estado de entrega no banco evita reenviar convites já marcados como enviados. Falhas permanecem recuperáveis, sem expor credenciais ou respostas internas do provedor. Confirmação da API representa aceitação para envio, não comprova recebimento na caixa do usuário.

## Validação restante

1. A tela publicada não tinha “Esqueci minha senha”. A opção e a página `/recuperar-senha` foram adicionadas na branch de teste, com pedido de email e atualização da senha após evento de recuperação validado pelo SDK. Antes da publicação, conferir `https://agrigeest.netlify.app/recuperar-senha` entre os Redirect URLs autorizados em Authentication → URL Configuration. Confirmar a chegada de um email solicitado pelo próprio usuário após disponibilizar essa versão. Não solicitar o teste na versão antiga.
2. Configurar os segredos do transporte comercial somente no servidor, sem ativar o envio antes da homologação do banco e do cliente correspondente.
3. Publicar em ambiente de homologação e enviar um convite autorizado a uma caixa de teste real. Conferir entrega, cadastro, confirmação de email, aceitação, função/fazenda e revogação.
4. Atualizar o backup e concluir a validação da publicação e do retorno antes de integrar à main.

Os testes automatizados usam respostas simuladas: transporte restrito ao Resend, remetente restrito ao domínio, chave estável para repetição, erro sem vazamento de segredo, rejeição de origem indevida, autenticação obrigatória e manutenção do convite em caso de falha. Também foram executados os testes anteriores de convites e configuração comercial: 10 testes passaram.

Referências: https://resend.com/docs/api-reference/emails/send-email e https://resend.com/docs/dashboard/emails/idempotency-keys.

## Recuperação de senha

A verificação TypeScript e os builds comerciais de revisão passaram. O teste de navegador com API simulada passou para pedido de recuperação, endereço de retorno, abertura do formulário somente após PASSWORD_RECOVERY, rejeição de senhas diferentes e atualização com senha de 8 caracteres contendo letras e números. O teste também confirmou o cadastro existente e a abertura do gestor. Nenhuma senha real foi alterada e nenhum email foi enviado. A disponibilidade no site e a entrega SMTP permanecem pendentes da publicação e do teste real.

O usuário também confirmou manualmente a chegada do email na caixa local e o sucesso da recuperação no piloto.

## Preparação do teste real de transporte

`scripts/validate-resend-mail.mjs --send-confirmed-test` envia uma única mensagem de teste ao email próprio preenchido pelo usuário em `checks.local/licensing-local/resend-validation.env.local`. A credencial é lida somente desse arquivo ignorado pelo Git. O script não usa Supabase nem acessa banco de dados. Ele exige chave e destinatário preenchidos, restringe remetente/provedor e mantém o identificador da tentativa. Uma tentativa já aceita não é repetida; tentativa antiga ou mudança de destinatário exige revisão. Falhas não exibem respostas privadas do provedor. O teste ainda depende do preenchimento do arquivo e da confirmação de recebimento pelo usuário.

As mensagens da equipe e da consultoria distinguem caixa local de encaminhamento por email; a aceitação pelo serviço de envio não é descrita como prova de entrega na caixa real. A verificação TypeScript e os cinco testes de convite/transporte passaram após esse ajuste.

## Homologação do convite completo

O usuário confirmou o recebimento do teste real do Resend. A regressão `tests/operational-pilot-team.browser.cjs --local-only` passou para convite, cadastro com fazenda/função preenchidos, confirmação de email, aceitação, autorização de aparelho pelo proprietário, permissões, mudança de função, desligamento, recontratação, consultoria e delegações, cancelamento e reativação com MFA. Os cenários fictícios da regressão foram removidos e os hashes dos dados públicos anteriores permaneceram iguais. Dois seletores antigos do teste foram atualizados para os textos atuais da interface.

`scripts/homologate-invitation-local.mjs --prepare-and-send-local-invite` preparou um cenário manual separado no banco piloto local, com proprietário fictício e licença gratuita de teste. O convite de monitor de campo foi encaminhado pelo Resend somente ao destinatário já confirmado, com o assunto “Convite de homologação — DZ Soluções Agrícolas”. O endereço do convite é local e deve ser aberto neste computador. Esta configuração não altera o transporte de emails geral do piloto e não habilita envio em produção.

O cenário manual fica identificado no arquivo privado `checks.local/licensing-local/real-invitation-homologation.local.json`, preservando a tentativa para não repetir o envio. O proprietário, a fazenda e a licença fictícios permanecem disponíveis enquanto o usuário testa. A conta destinatária existente não recebe alterações de perfil ou de senha pelo script. Se for necessário criar uma conta no piloto, a confirmação de cadastro ainda chega à caixa local.

O usuário confirmou a aceitação manual. A execução de `scripts/homologate-invitation-local.mjs --verify-local-invite` passou: destinatário correto, função Monitor de campo, vínculo à fazenda fictícia correta e perfil anterior preservado. O resultado está em `checks.local/licensing-local/real-invitation-homologation-result.json`. O Supabase de produção e a main não foram alterados. A validação demonstra envio real pelo Resend e aceitação no piloto local; a publicação e a validação do fluxo hospedado continuam pendentes.
