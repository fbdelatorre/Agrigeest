# Gestor real de cortesias e preços — 02/12/2026

O usuário confirmou o teste final do ciclo offline e autorizou avançar automaticamente nas etapas que possam ser testadas pelo agente. A confirmação foi registrada separadamente das provas automatizadas; não se afirma ter executado SQLite em um celular físico.

## Painel publicado

https://6b10833f8c2b9bee9b315418--agrigeest.netlify.app

É um painel separado para o administrador da plataforma, não para os usuários das fazendas. Usa a autorização administrativa já existente no servidor e exige MFA. A conta administrativa designada continua sendo `fabricio.grupodelatorre@gmail.com`; a conta proprietária da fazenda é distinta. Nenhum email administrativo foi embutido no build.

O painel permite consultar licenças e histórico, criar licença gratuita pendente para uma conta verificada, conceder/renovar/retirar cortesia e configurar preços de planos e adicionais. A busca do titular compara o email completo com contas verificadas e consulta o servidor automaticamente quando necessário. Ao criar uma licença, não transfere empresa, talhões ou lançamentos.

Os campos têm valores padrão editáveis: propriedade, mensal, validade sugerida de 30 dias e nenhum adicional. Cortesia sem prazo exige apagar explicitamente a data. Concessão e retirada pedem confirmação com o nome da licença e motivo obrigatório; o servidor registra a auditoria. A retirada preserva o histórico e pode impedir novas escritas após a revalidação, sem apagar pendências offline.

As oito configurações de preço cobrem propriedade/consultoria, mensal/anual e plano base/adicional. Os valores existentes são preenchidos automaticamente. O painel informa as cotas de quatro usuários, seis aparelhos para fazenda e cinco para consultoria, mais dois aparelhos por usuário adicional. Valores de contratos anteriores não são recalculados ao mudar o catálogo.

## Escopo desta publicação

Foi acrescentado o modo `VITE_LICENSING_MANAGER_OPERATIONS_ONLY=true`. Ele não oferece contratação, ativação paga manual, edição de pagamentos, conversão de ambientes ou processamento financeiro. Contratos pagos não são convertidos em cortesia por esta tela. A proteção no cliente reduz ações acidentais; MFA, autorização e RLS do servidor continuam sendo a fronteira de segurança.

As funções canônicas existentes foram reutilizadas. Não houve migração, alteração de RLS, autorização de novas contas, concessão de cortesia real ou configuração de preço real pelo agente. Não houve envio de convite nem cobrança. O Asaas de produção permanece desativado e o site principal não foi substituído. A main permaneceu inalterada.

## Validação

- TypeScript do gestor aprovado.
- Oito testes de política, controle administrativo, contratação e assinaturas aprovados.
- Navegador com respostas fictícias: outra conta recusada, exigência de MFA, URL de cliente sem desvio de papel, criação pendente, concessão/retirada com auditoria, preços e layout de celular sem transbordamento.
- Nova cópia do backup real em contêiner sem rede nem portas: RPCs PostgreSQL exigiram MFA e conta administrativa, criaram/concederam/retiraram licença fictícia e configuraram preços com idempotência. O ROLLBACK preservou todos os registros e metadados de segurança da cópia.
- Publicação real: HTML e assets conferidos por SHA256, CSP fixa ao Supabase esperado, tela anônima mostra apenas login e consulta remota em somente leitura confirmou uma única conta administrativa com MFA obrigatório e cobrança desligada.

Relatórios privados: `checks.local/licensing-local/latest-manager-operations.local.json`. Scripts: `prepare-manager-operations.mjs --prepare-only`, `rehearse-manager-operations.mjs --isolated-only`, `publish-hosted-manager-review.mjs --draft-operations-only` e `verify-manager-operations.mjs --read-only`.

## Dependências para cobrança real

O titular deve definir os preços no painel. Sem preço configurado, a contratação continua bloqueada. A chave da conta Asaas de produção deve ser fornecida pelo arquivo privado `checks.local/licensing-local/asaas-production.env.local`, preenchendo somente `AGRIGEST_LICENSE_ASAAS_API_KEY`; não enviar a chave no chat. `AGRIGEST_LICENSE_ASAAS_ENABLE_PRODUCTION=false` foi mantido, sem publicação de segredo.

Depois dessas configurações, será possível preparar o webhook/retorno e a liberação comercial específica. Nenhuma cobrança real de teste será feita automaticamente. Titularidades das outras fazendas existentes continuam pendentes de confirmação; esta etapa não amplia a ativação agrícola para elas.

## Retorno

O código anterior está na tag `agrigest-antes-gestor-cortesias-precos-2026-12-02`. O painel anterior continua disponível. Como esta etapa publica somente um frontend separado, retornar a ele não modifica o banco. Se o titular efetuar uma alteração real, ela terá seu próprio registro de auditoria e deverá ser revertida por ação dirigida, preservando lançamentos posteriores; não restaurar o dump inteiro sobre produção.
