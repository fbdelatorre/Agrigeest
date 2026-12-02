# Aplicativo completo em consulta: homologação antes da ativação

Preview separado: https://6b0fed8dd50887fab42404cb--agrigeest.netlify.app

## Escopo

Publicação do PWA completo para conferir telas e dados agrícolas existentes, com banner de consulta, usando somente a chave pública. O caminho de leitura legado permanece nesta compilação: o contexto comercial exige ativação operacional, que ainda está pendente. Esta etapa não homologa como concluída a aplicação das novas permissões comerciais no cliente real; não modifica nem contorna o gate comercial. A main e o site principal continuam inalterados.

Somente o build explícito `VITE_APPLICATION_REVIEW=true` ativa as proteções da homologação. A política instalada antes do aplicativo permite leituras REST/Storage, RPCs de leitura enumerados e login/renovação/saída de sessão; bloqueia outras gravações, funções Edge e RPCs desconhecidos antes da rede. O banco continua aplicando RLS e as permissões reais de cada conta. A política do frontend é uma proteção adicional deste preview, não substitui autorização no servidor.

Envios automáticos da fila de campo são suspensos. Escrita/remoção de entradas da fila também são recusadas nessa compilação. Não há importação, limpeza ou migração das filas dos aplicativos existentes. Este preview tem origem própria: seus cookies, localStorage, IndexedDB, service worker e caches são separados do endereço de produção. Apenas abrir o preview não autoriza aparelho nem ocupa vaga.

Os formulários existentes fazem parte do aplicativo completo, mas esta versão não deve ser usada para lançar dados: os envios estão bloqueados. Cadastro, alteração de senha e funções de satélite que gravam cache no servidor também ficam bloqueados; usar as versões habituais para essas ações. Não foi alterado o comportamento padrão do aplicativo quando a flag de revisão está desligada.

## Evidências

- TypeScript do aplicativo passou.
- Testes da política conferiram recusa de REST/Storage mutáveis, alteração de conta, cadastro, funções Edge e RPCs desconhecidos, incluindo tentativas com método GET; leituras autorizadas e autenticação de sessão permanecem possíveis.
- Navegador com backend simulado abriu o PWA, consultou um talhão e confirmou o banner de consulta. Três tentativas de gravação foram bloqueadas com 403 antes da rede.
- Uma pendência fictícia foi inserida diretamente no IndexedDB do contexto descartável de teste. Após recargas online e offline, usando o service worker real do build, a entrada permaneceu exatamente igual e nenhum envio ocorreu. O talhão continuou disponível. Desktop e celular passaram sem transbordamento.
- A publicação usou draft separado e conferiu que o deploy principal não mudou. Não houve SQL de mutação, ativação de licença, alteração de RLS ou envio de lançamento real nesta etapa.

O ensaio offline usa dados fictícios e não comprova migração das filas reais dos usuários. Essa migração não foi executada. O teste manual de leitura com a conta proprietária e de abertura offline do preview ainda precisa de confirmação.

## Teste manual

Entrar com a conta habitual proprietária do Grupo Delatorre, selecionar a safra e conferir Áreas, Estoque, Operações, Monitoramento e Pluviometria. Abrir as páginas online antes de testar sem conexão. Depois ativar modo avião/desconectar a rede e recarregar uma página já visitada. Os dados previamente carregados devem abrir com o aviso de consulta. O mapa base depende dos mosaicos disponíveis e não é prometido como mapa offline completo.

Não desinstalar o aplicativo existente, não limpar dados do navegador e não copiar/apagar pendências para este preview. Continuar os lançamentos reais no aplicativo habitual.

## Restauração e continuidade

Ponto anterior: tag `agrigest-antes-pwa-consulta-2026-12-02`. Os backups restaurados e seus relatórios anteriores permanecem preservados. Não houve mutação remota de aplicação a desfazer nesta etapa. A próxima ativação deverá tratar o cliente comercial, as permissões e o retorno operacional, preservando filas e registros posteriores; não está autorizada automaticamente por um teste positivo de consulta.
