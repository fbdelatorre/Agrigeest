# Funções hospedadas — publicação desativada

## Resultado

As seis funções novas de licenciamento foram publicadas no projeto real: `asaas-webhook`, `asaas-checkout`, `asaas-check-payment`, `asaas-reconcile`, `team-invite` e `offline-authorization`. Todas começam atrás de um bloqueio geral independente, mantido desativado por padrão. O banco também permanece com controles operacionais/comerciais desligados. Não houve merge na main, atualização do cliente publicado ou ativação de licença.

Foram aprovados 18 testes locais, incluindo a inicialização dos seis entrypoints sem chaves de provedor e sem chamadas de rede. Após a publicação, 24 verificações HTTP reais passaram: POST bloqueado com `LICENSING_NOT_ENABLED`, origem indevida recusada, método GET recusado e preflight CORS permitido apenas à origem prevista. Esses testes comprovam o bloqueio enquanto desativado; não equivalem à homologação das operações comerciais habilitadas.

## Credenciais e preservação das integrações anteriores

As credenciais foram preparadas somente em diretório privado protegido, fora do Git e fora dos arquivos de cliente. Foram gerados segredo HMAC de convite, tokens de webhook/worker e uma nova chave privada P-256 para o servidor. A configuração pública correspondente está separada para fixação futura nos clientes. Nenhuma autorização offline foi emitida.

Como os segredos do Supabase são compartilhados entre funções do projeto, credenciais de provedor do licenciamento usam o prefixo `AGRIGEST_LICENSE_`. Não reutilizam `RESEND_API_KEY`, `TEAM_INVITE_SECRET` ou variáveis genéricas de outras funções. O piloto local mantém seus nomes anteriores. Os controles de email e offline continuam falsos. O Asaas fica explicitamente em produção com autorização de produção falsa e sem chave de API comercial; não foi copiada a chave Sandbox para o projeto real.

As funções existentes `invites` e `precision-sentinel` foram preservadas. A atualização do ambiente do projeto aumentou suas revisões, mas os hashes do código, caminhos de entrada e configurações de autenticação permaneceram iguais. Todos os segredos anteriores, incluindo os do Copernicus, mantiveram os mesmos hashes. Não houve exclusão de funções ou segredos.

## Verificação do banco depois da publicação

O verificador da instalação inativa passou novamente: RLS nas novas tabelas, schema privado fechado aos papéis públicos, homologações ainda não aprovadas, titular e equipe preservados, nenhum pagamento e nenhum gestor comercial ativado. O teste em transação READ ONLY no papel autenticado confirmou acesso legado ao mapa e estoque da fazenda correta, sem áreas de outras fazendas.

## Artefatos e recuperação

O ponto de restauração do código anterior é a tag `agrigest-antes-funcoes-hospedadas-2026-12-01`. A preparação/publicação e a verificação são feitas por `scripts/publish-hosted-functions-disabled.mjs` nos modos `--prepare`, `--publish-disabled` e `--verify-disabled`. A publicação usa nomes explícitos e nunca `--prune`. Recusa substituir uma função preexistente com o mesmo nome sem revisão.

O índice privado `checks.local/licensing-local/latest-hosted-functions.local.json` aponta para o pacote exato, seus hashes, os segredos protegidos e os relatórios. As funções desse pacote substituem os arquivos Edge antigos incluídos no pacote de instalação SQL: não republicar aquelas cópias antigas. O bloqueio geral deve permanecer falso até uma etapa explícita de homologação. O backup do banco anterior à instalação continua preservado e não é substituído por estes artefatos.

## Pendências

Ainda faltam validar clientes conectados ao servidor real, emails de autenticação pelo SMTP, convite hospedado com permissões habilitadas de forma controlada, chave pública offline fixada nos clientes, retorno operacional e cobrança comercial com credencial e configuração Asaas de produção. Nenhum desses itens foi marcado como aprovado automaticamente. O teste real de Resend/convite anterior usava o piloto local; a publicação atual valida somente o estado hospedado desativado.
