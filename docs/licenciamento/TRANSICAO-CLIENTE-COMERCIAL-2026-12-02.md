# Transição do cliente com licenciamento — preparação completa

Preview comercial protegido: https://6b0ff3f2cfc7727d6003b71f--agrigeest.netlify.app

## Entrega

Dois artefatos do PWA completo foram compilados com o projeto real fixado, ambiente de produção explícito, chave pública e a chave pública offline do pacote hospedado existente. O preview tem licenciamento efetivo no cliente e bloqueio adicional de mutações. O release comercial, sem esse bloqueio adicional, foi compilado e testado com backend simulado e permanece privado, sem publicação. Cobrança permanece desligada nos dois.

O preview anterior usava leitura legada. Este usa o gate comercial: se a fazenda ainda não estiver ativada, mostra **Preparação do acesso com licença**, consulta somente os vínculos autorizados da conta e explica como conferir as pendências. Não concede acesso agrícola por fallback nem altera licença, vínculos ou perfis para liberar a tela. Os dados de uma organização não são inferidos da conta administrativa do gestor.

O estado inicial real continua pendente e sem aplicação de restrições. Portanto ver a tela de preparação no preview é o resultado esperado. O teste manual anterior do aplicativo em consulta não é reutilizado como aprovação do cliente comercial ativado.

## Preservação e exportação

A chave de sessão e o IndexedDB `agrigest-field-data`, store `field-records`, são mantidos. Nenhuma migração altera IDs, autoria, fazenda, safra ou relações entre monitoramento e recomendação. O esquema do armazenamento nativo não foi modificado. Seleção e concessões comerciais continuam separadas por API/conta/fazenda, sem reutilizar permissões do piloto.

A página **Meus lançamentos não enviados** recebeu exportação JSON da própria conta, com nova conferência da sessão antes do download. Exportar não altera a fila, não marca envio e não contém sessão, prova de aparelho ou chave de assinatura. O inventário inclui pendências bloqueadas e destaca inconsistências de escopo no arquivo sem descartá-las. Exportação não equivale a sincronização ou restauração automática; não foi criado um importador que pudesse contornar permissões.

O botão opera no armazenamento da origem/instalação aberta. Um preview separado não consegue ler IndexedDB, SQLite ou cache do aplicativo habitual. Não copiar ou apagar pendências para “migrar” entre endereços. A atualização da instalação habitual deverá manter a mesma origem e armazenamento; aparelhos novos precisam da aprovação correspondente.

## Validação executada

- Nove testes unitários e TypeScript passaram: configuração comercial, recusa de credenciais privilegiadas, escopos, exportação própria, preservação de registros e bloqueio de mutações do preview.
- O teste dos módulos comerciais reais verificou assinatura, contrato HTTP, isolamento, expiração, preservação de sessão, prova do aparelho, pedido de pagamento e fila. Usou chave fictícia de teste e backend simulado; não emitiu autorização real de campo.
- `client-transition-upgrade.browser.mjs` abriu o PWA anterior, inseriu pendências fictícias no IndexedDB e atualizou o **service worker real na mesma origem** para o release comercial. Sessão, fila e dados auxiliares foram preservados.
- Antes da liberação, nenhuma pendência foi enviada. A exportação continha somente os quatro registros não enviados da própria conta, excluindo outra conta, e não modificou a fila.
- Com a fazenda simulada em consulta, o servidor negou escrita e os registros ficaram destacados com bloqueio de autorização. Após aprovação simulada, os três registros da fazenda selecionada foram enviados na ordem monitoramento, recomendação, chuva. Recarregar não duplicou os envios.
- Registros de outra conta e de outra fazenda permaneceram pendentes e separados. A página de pendências abriu offline e manteve a fila.
- Retornar ao acesso bloqueado preservou os registros. Atualizar novamente para o preview protegido bloqueou mutações REST, RPC administrativo e emissão offline antes da rede, mantendo a fila.
- Login do preview publicado abriu em computador e celular sem erro JavaScript e sem envio de formulários.
- As seis funções hospedadas passaram em 24 verificações HTTP: continuam desligadas, origens indevidas são recusadas e funções anteriores são preservadas. Nenhuma cobrança, convite ou autorização real foi emitida.

Os cenários de revalidação/sincronização foram simulados; a regra SQL de licença, aparelhos, RLS e retorno já foi conferida separadamente na restauração atualizada. Não confundir essas evidências com teste de escrita no banco real ou migração de pendências reais dos usuários.

## Pacote e retorno

`scripts/finalize-client-transition.mjs --prepare-only` verifica todos os hashes dos dois builds e exige os relatórios positivos. Registra inventário de fontes, chave pública fixada, deploy principal anterior e plano de transição/retorno. O índice privado é `checks.local/licensing-local/latest-client-transition-package.local.json`; não enviar `checks.local` ao Git.

Sequência operacional preparada: conferir pendências na origem habitual; coordenar atualização do cliente e ativação da única fazenda escolhida; proprietário autoriza a própria instalação e aprova pedidos dos funcionários; revalidar cada pendência no servidor antes de enviar; diante de falha, suspender sincronização e aplicar retorno dirigido sem restaurar dump integral sobre novos lançamentos. O ensaio anterior provou preservação de registro criado depois da ativação.

Ponto de código anterior: `agrigest-antes-transicao-cliente-2026-12-02`. A main, o site principal e os backups continuam preservados. Nenhum instalador foi gerado nem configuração de segurança do Windows modificada.

## Condições restantes para ativar

O pacote está preparado; `productionActivationApproved=false` e `releasePublished=false` são explícitos. Não marcar automaticamente `publication_approvals` como aprovado. Ainda são necessários: conferência manual do preview comercial com a conta real; revisão final/janela de ativação; emissão e renovação da autorização offline **real** no aparelho aprovado antes do trabalho de campo; validação da atualização nativa correspondente; configuração e homologação próprias caso seja liberada cobrança Asaas de produção. O teste de consulta não habilita cobrança nem substitui essas verificações.

Para a conferência atual, entrar no preview com a conta proprietária habitual. Ver os vínculos do Grupo Delatorre e abrir **Conferir e exportar meus lançamentos não enviados**. Nesse endereço novo, zero pendências é normal. Continuar os lançamentos reais no aplicativo habitual e não limpar seus dados.
