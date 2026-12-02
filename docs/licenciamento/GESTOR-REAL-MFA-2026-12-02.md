# Gestor real: acesso exclusivo e consulta

## Escopo publicado

Preview: https://6b0fe65fee27c804390c0c81--agrigeest.netlify.app

A versão oferece login administrativo, configuração/confirmação de autenticador e consulta de licenças. A conta administrativa é a previamente confirmada pelo titular do aplicativo, registrada em arquivo privado. Ser proprietário ou administrador de fazenda não concede esse papel. A conta gestora e a conta proprietária do Grupo Delatorre são distintas; não foram substituídas uma pela outra.

O parâmetro de compilação `VITE_LICENSING_MANAGER_READ_ONLY=true` remove o portal de contratação e os controles de alteração. O cliente também recusa chamadas RPC de mutação nesse modo. Essa restrição da interface serve à homologação gradual: a autorização administrativa real é conferida no servidor e exige MFA. Não se trata de criar um novo papel de banco somente leitura; o papel do titular continua sendo o de gestor da plataforma, protegido pelas regras administrativas existentes.

O frontend contém somente a chave pública. Não contém credenciais de pagamento, SMTP, serviço ou banco. O deploy é draft separado; o deploy principal do Netlify e a main não foram alterados. Acesso direto com `?area=cliente` permanece na tela administrativa nesta compilação. Não foi gerado instalador.

## Segurança e preservação

Foi criado novo backup após o encerramento do teste de convite: 98 tabelas restauradas em contêiner sem rede e sem portas expostas. Foram conferidos dados, RLS, funções, privilégios, chaves estrangeiras e valores de 91 blocos COPY, incluindo precisão geográfica e autenticação. Os backups anteriores e o piloto local permanecem preservados.

`prepare-hosted-platform-manager.mjs --rehearse-only` clonou a restauração isolada e ensaiou a autorização exata. Uma falha proposital confirmou rollback. As provas verificaram: conta designada sem MFA não lê registros administrativos; MFA confirmado permite consulta; fator revogado e sessão vencida bloqueiam; outra conta confirmada continua recusada. As sessões e o fator fictícios foram criados somente no ensaio e revertidos. Dados públicos e Auth permaneceram iguais.

Após o ensaio, `--authorize-designated-account` habilitou exclusivamente a conta previamente confirmada, com `require_mfa=true`, e registrou o evento de auditoria. Não criou fator de autenticação nem sessão real. A conferência final remota mostrou estrutura/políticas iguais ao backup e todos os dados iguais, exceto o papel administrativo e seu evento de auditoria. As licenças permanecem pendentes; cobrança, offline comercial, controles agrícolas e aprovação de produção continuam desativados. Não foram modificados perfis, estoques, talhões ou lançamentos.

## Validação

- TypeScript do gestor passou.
- Navegador com respostas simuladas: recusa de outra conta, exigência de MFA, consulta após confirmação e ausência de ações de alteração/contratação; desktop e celular sem transbordamento.
- Preview real: login administrativo e aviso de consulta abrem em desktop e celular, sem erros JavaScript; tentativas anônimas nos RPCs administrativos são recusadas.
- Conferência real de preservação passou em `verify-hosted-manager-review.mjs --read-only`.

A configuração de MFA e a abertura da lista pelo titular real ainda dependem do teste manual. Os testes isolados não substituem essa confirmação. Entrar com a conta administrativa já cadastrada, clicar em **Configurar ou usar autenticador** e digitar o código somente na página. QR code, chave e códigos do autenticador não devem ser enviados no chat.

## Restauração e continuidade

O ponto de código anterior está na tag `agrigest-antes-gestor-real-mfa-2026-12-02`; o backup anterior à autorização está registrado no estado privado `latest-hosted-platform-manager.local.json`. Restaurar o código não remove automaticamente o papel administrativo remoto. Para suspender esse acesso, revogar somente a entrada designada em `licensing_private.platform_admins`, preservando as contas e o histórico. Não executar restauração integral sobre produção sem revisar lançamentos posteriores.

Somente após confirmar o MFA real e a consulta será preparada a próxima etapa comercial. A ativação de licenças, convites operacionais, regras agrícolas e Asaas de produção requer etapas próprias; não ocorreu nesta publicação.

Em 02/12/2026 o titular enviou print com **Verificação concluída**, duas licenças pendentes, zero pagamentos e três eventos. O MFA e a consulta reais desta etapa foram confirmados manualmente. A sequência é o teste restrito de cortesia documentado em `CORTESIA-HOSPEDADA-HOMOLOGACAO-2026-12-02.md`, mantendo os controles agrícolas e financeiros desligados.
