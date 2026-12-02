# Convite hospedado — homologação restrita

## Escopo e preparação

Após confirmação manual de recuperação e cadastro reais, foi preparada a homologação do convite com uma organização fictícia. Não foi ativada nenhuma licença, cobrança, emissão offline ou aplicação das restrições comerciais nas fazendas reais.

Um novo backup foi exportado incluindo `licensing` e `licensing_private`, que agora já existem na produção. Foram restauradas e conferidas 97 tabelas e os valores de 90 blocos COPY em contêiner sem rede/portas. O backup anterior não foi removido. O script de exportação passou a incluir os dois schemas quando presentes.

O ponto de restauração do código é `agrigest-antes-convite-hospedado-2026-12-01`. SQL, identificadores e relatórios ficam em diretório privado sob o novo backup, indicado por `checks.local/licensing-local/latest-hosted-invitation-test.local.json`.

## Permissão temporária sem licença ativa

A tabela privada `invitation_homologations`, com RLS e sem acesso dos papéis públicos ou service_role, identifica apenas a organização fictícia por até 24 horas. A organização não possui `operational_institution_id` nem matrícula operacional. Sua licença continua pendente, gratuita e com valor zero. Nenhum perfil existente foi transferido para ela.

As rotinas canônicas `team_owner`, `workspace_invite` e `workspace_accept` receberam uma condição adicional restrita a esse registro privado. A condição exige organização sem vínculo agrícola, licença pendente com valor zero e todos os controles comerciais/operacionais desligados. Não foi alterada `license_live`; a licença fictícia não se torna ativa. Identidade, sessão, proprietário, destinatário confirmado, capacidade e função continuam sendo conferidos pelas rotinas originais. Os donos dessas rotinas recebem execução interna do helper; usuários e service_role não recebem esse privilégio.

O projeto/ambiente do backend foi vinculado ao projeto real em produção, preservando `operational_enabled=false`, `billing_enabled=false`, `offline_enabled=false` e `production_approved=false`. Isso configura a identidade do backend, sem aprovar ou ativar capacidades comerciais. Todas as licenças seguem pendentes e nenhuma matrícula de fazenda tem `enforce=true`.

O ensaio isolado confirmou: convite pelo proprietário, recusa de uma licença real pendente, recusa de outra conta no aceite, função Monitor de campo atribuída ao destinatário, ausência de leitura de áreas/estoque de outras fazendas, expiração da permissão e encerramento restaurando as três definições anteriores. Falha deliberada na instalação reverteu integralmente a transação. Os registros públicos e de Auth anteriores ficaram iguais no ensaio. Depois da instalação restrita real, nova comparação confirmou todos os registros públicos iguais ao backup.

O arquivo privado `close-test.sql` revoga a permissão e restaura as três funções anteriores, sem excluir a conta ou o histórico do teste. A permissão deixa de funcionar por expiração e também deixa de funcionar se os controles comerciais forem ativados; não é uma liberação geral de licenças.

## Web e função preparadas

O preview atual é `https://6b0f8100c23726beec4f5c81--agrigeest.netlify.app`. Ele inclui envio pelo proprietário, entrada pelo email do convite, aceite canônico e conferência do vínculo. Usa somente chave pública. Não oferece formulários agrícolas, aprovação de aparelhos ou cobrança. O retorno `/convite` foi adicionado juntamente com os retornos de cadastro/recuperação, preservando os anteriores e os demais parâmetros remotos.

O helper do portal aceita somente `/convite` no domínio principal ou em permalink HTTPS de 24 caracteres hexadecimais do mesmo site Netlify. Destinos externos, querystrings de redirecionamento, credenciais e rotas diferentes são recusados. A URL de homologação é configurada somente no servidor.

A função `team-invite` foi republicada com sua chave de capacidade própria, ainda falsa. O bloqueio geral e o de offline permanecem falsos. A nova capacidade não libera as cinco funções financeiras/offline. As verificações HTTP confirmaram as seis bloqueadas. Código das outras funções e hashes dos outros segredos permaneceram iguais. A CLI retorna o hash no campo `value` nesta versão; os verificadores agora validam um hash de 64 caracteres e usam `digest` ou `value`, evitando uma comparação de campos ausentes.

Os testes TypeScript, de convites, de feedback de recuperação, de portais e de bloqueio hospedado passaram. No navegador, respostas simuladas confirmaram envio pelo proprietário, recusa de outra conta, aceite pela conta correta e exibição da função sem links de operação. O preview publicado também abriu em desktop/celular. Não foi enviado convite real nesta etapa.

## Aprovação específica pendente

A revisão automática rejeitou `scripts/configure-licensing-api.mjs --expose-licensing-only`: adicionar `licensing` à lista de schemas da API amplia a superfície pública e exige autorização explícita para esse ajuste exato. A alteração não foi executada, não foi contornada e foi solicitada aprovação ao usuário. `licensing_private` não será exposto. O script preserva os schemas existentes, confere uma única mudança declarada e preserva os outros parâmetros.

Após essa autorização, executar o script de configuração da API. Somente depois de seu relatório aprovado será possível usar `scripts/publish-hosted-invitation-test.mjs --enable-test`, que exige esse artefato. Então conferir que JWT inválido/origem indevida são recusados, que as outras cinco funções continuam bloqueadas e que o usuário consegue enviar/aceitar o convite pela conta correta. O fluxo hospedado positivo continua pendente da autorização e do teste manual; não o marcar como concluído apenas pelos ensaios.

Não repetir a instalação já concluída: para conferência, usar `prepare-hosted-invitation-test.mjs --verify-test-only`. Caso a permissão de 24 horas vença antes do teste, revisar o estado e preparar uma renovação controlada, sem ativar licenças. A main e o deploy principal permanecem intactos.
