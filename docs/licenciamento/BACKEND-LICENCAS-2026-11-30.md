# Backend de licenças — emissor hospedável e validação de 30/11/2026

Esta etapa preparou a Edge Function `offline-authorization`, validou seu código compartilhado e exercitou a RPC real na cópia isolada do banco. Não houve deploy, alteração de segredos remotos, cobrança, mudança na base real ou integração à `main`. O piloto aberto não foi reiniciado nem atualizado.

## Emissor de autorização offline

`supabase/functions/offline-authorization/index.ts` usa os módulos compartilhados `offlineRuntime.mjs` e `offlineAuthorization.mjs`. A função fica indisponível se não houver ativação explícita, projeto/URL/audiência coerentes e chave de assinatura cujo identificador corresponda à configuração.

O servidor usa a chave pública do Supabase e o JWT do usuário para consultar Auth e executar `licensing.operational_offline_authorization`. Não usa `service_role` para conceder acesso. O contexto de fazenda, licença, instalação e prova local é encaminhado à RPC; o banco deve conferir a sessão, autorização do aparelho, vínculo e permissões. Uma falha da RPC nunca produz uma assinatura.

Antes de assinar, o emissor também verifica identidade, sessão, fazenda, instalação, licença de origem, hash da prova, audiência, validade e permissões. A concessão fica limitada a sete dias e ao prazo menor devolvido pelo banco. Estoque, execução de operações, mapas e manutenção não recebem acesso offline por esse token. Monitor de campo pode registrar monitoramento e chuva; as demais funções autorizadas podem registrar também recomendações. Recomendar continua sem movimentar estoque.

As assinaturas ECDSA P-256/SHA-256 usam o formato IEEE-P1363 compatível com o verificador do aplicativo. A chave privada pertence somente ao servidor; `publicConfig` contém apenas JWK pública e identificador. O cliente ganhou uma opção explícita de audiência, mantendo o piloto como padrão. A configuração real futura deverá fixar a audiência do projeto e a chave pública no cliente; não se confia em uma audiência recebida no próprio token.

O endpoint limita o corpo a 1.024 bytes, aceita apenas os campos esperados, aplica uma lista de origens e responde com `Cache-Control: no-store`. As configurações novas constam em `.env.example`, com emissão desativada. Nenhuma chave de produção foi gerada ou escrita nesta etapa. Não colocar a chave privada em variáveis `VITE_*`.

## Validação executada

Passaram 17 testes automatizados cobrindo assinatura, audiência e chave fixadas, corpo/origem inválidos, tentativa de ampliar permissões, indisponibilidade de Auth/RPC, preservação do JWT do usuário e configuração incorreta. Os testes de cobrança também passaram: preço definido no servidor, primeira cobrança no dia da contratação, retorno do checkout sem confirmação indevida, prevenção de duplicidade, confirmação canônica, adicionais após pagamento e preservação de faturas anteriores.

Esses testes de cobrança são determinísticos, com respostas de provedor simuladas; não criaram novas cobranças nem consultaram a conta Asaas real. O adaptador hospedável foi executado em Node/WebCrypto nos testes, não em uma Edge Function publicada.

Além deles, `node scripts/test-offline-backend-db-local.mjs --isolated-only` passou em seis cenários com a RPC PostgreSQL real da cópia de migração:

1. Emissão válida e assinatura conferida pelo verificador do aplicativo.
2. Licença com prazo de um dia limitando a concessão offline.
3. Aparelho revogado sem autorização.
4. Licença cancelada sem autorização.
5. Sessão encerrada sem autorização.
6. Contexto de outra fazenda sem autorização.

Cada cenário usou uma transação revertida e comparou os registros e metadados antes/depois. A matrícula foi ativada apenas dentro dessas transações. O contêiner permaneceu sem rede e sem portas publicadas e foi desligado ao final. A chave de assinatura desses testes foi efêmera, criada em memória.

O teste com banco usa a audiência local atual da RPC. A audiência comercial é validada nos testes do adaptador, mas sua emissão pelo banco hospedado ainda depende da migração comercial descrita abaixo. Isso não é homologação de produção.

## Diagnóstico antes de publicar

`node scripts/audit-backend-publication-local.mjs --check-only` lê exclusivamente os metadados do ensaio e gera `backend-publication-readiness.json` na pasta privada. Não lê chaves nem habilita recursos.

O diagnóstico encontrou sete rotinas com restrições explícitas de piloto e 20 rotinas que usam regras de `test_mode` e exigem revisão de ambiente. As categorias podem se sobrepor. A RPC offline ainda emite `agrigest-local-pilot-offline`, que o novo endpoint hospedável comercial rejeita corretamente. Não remover essas restrições por substituição global de texto nem ativar cobrança de produção para contorná-las.

Os relatórios da integração e da auditoria estão junto ao ensaio indicado em `checks.local/licensing-local/latest-production-migration-rehearsal.local.json`, fora do Git. Eles são evidências locais; não autorizam publicação automaticamente.

## Próxima etapa concreta

Preparar um perfil comercial explícito no SQL para substituir as dependências de piloto: seleção segura de ambiente, vínculo de empresa, validade de licença, aparelhos, reativação, cobrança e audiência offline. Ensaiar esse perfil novamente na cópia real, mantendo o modo de produção desativado por padrão. Só depois configurar e homologar os segredos, webhook Asaas e emissor no ambiente hospedado, a atualização dos clientes e o retorno operacional. Os dados atuais e as filas offline devem continuar preservados durante essa transição.
