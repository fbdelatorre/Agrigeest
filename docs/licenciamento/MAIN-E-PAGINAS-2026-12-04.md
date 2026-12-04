# Integração do licenciamento e atualização das páginas

Preparação em 04/12/2026 para integrar `codex/licenciamento-planejamento` na `main`.

## Interface

- Membros e licença: resumo da função, vagas e convites; seções de equipe, aparelhos e consultorias; aparelhos abertos para facilitar a aprovação. As ações continuam sujeitas às permissões do servidor, com autorização de aparelhos exclusiva do proprietário.
- Plano e licenças: cards com situação, validade, valores permitidos ao titular e capacidade; atalhos para pagamentos, contratação e vínculo com a empresa; explicação sobre cancelamento ao fim do período pago e reativação.
- Layout adaptado a computador e celular; navegação interna por botões de rolagem para preservar as rotas nativas do Windows e Android.

## Publicação

O contexto de produção do Netlify executa `scripts/build-production-web.mjs`. A compilação fixa o projeto Supabase já utilizado, habilita o licenciamento e a cobrança configurados e usa `https://agrigeest.netlify.app` como portal. Somente credenciais públicas entram no aplicativo. O build mantém a PWA e seu service worker.

Os retornos de autenticação preservam a lista anterior. Os novos convites e retornos de pagamento passam ao endereço principal, mantendo as origens anteriores e nativas autorizadas. Nenhuma migração de tabelas ou alteração de registros agrícolas é executada pela publicação do frontend.

## Verificação

- TypeScript e 108 testes automatizados aprovados.
- Interface completa com servidor fictício: proprietário e funcionário, desktop de 1366 px e celular de 390 px, sem corte horizontal; navegação nativa preservada.
- Compilação exata de produção: login, recuperação e planos abrem em desktop/celular sem chamadas externas no ensaio.
- PWA offline: estoque e operações carregados consultáveis; monitoramento, recomendação e chuva preservados e enviados sem duplicação; bloqueio por permissão mantém as pendências do autor; recomendação não baixa estoque.
- Atualização do worker antigo preserva armazenamento local e IndexedDB.
- Cancelamento e reativação respeitam a cobertura paga, sem chamadas ao provedor nos testes.

## Restauração

Fonte anterior ao visual: tag `agrigest-antes-visual-main-2026-12-04` e bundle privado em `checks.local/restorepoints/agrigest-antes-visual-main-2026-12-04.bundle`.

Deploy anterior do site: `6aff0d9c0e86cefc9cf6f980`. A cópia privada da configuração e os arquivos de retorno das URLs ficam no diretório indicado por `checks.local/licensing-local/main-rollout.local.json`. Não versionar esse diretório.

Uma reversão do frontend não deve restaurar o banco inteiro: pagamentos e lançamentos posteriores devem ser preservados. Para desfazer a interface, preferir novo commit de reversão ou republicar o deploy anterior, avaliando a compatibilidade dos acessos e retornos de convite/pagamento.

Os instaladores já distribuídos continuam sendo da versão 0.2.3. Este commit atualiza o código compartilhado e a PWA; novos binários precisam ser compilados para receber o novo visual.
