# Retomada do acesso e reenvio de pendências — 0.2.13

Um novo login troca o identificador da sessão. Antes de consultar as permissões operacionais, o aplicativo retoma a autorização da instalação já aprovada, usando a identificação e o segredo que permanecem no próprio aparelho. Não cria instalação, pedido de autorização ou vaga adicional.

A função `licensing.resume_device` exige sessão válida, vínculo atual, licença vigente, prova correta e aprovação do proprietário. Aparelhos revogados e aprovações de vínculos encerrados não são restaurados. Uma instalação diferente continua precisando de aprovação do proprietário. A confirmação de acesso e as cotas continuam a cargo do servidor.

Em **Meus lançamentos não enviados**, **Verificar acesso e reenviar** consulta a conta e as permissões atuais e envia o registro original. Se houver erro, o registro permanece salvo. O identificador original permite reconhecer uma gravação cuja resposta foi perdida. A recomendação continua aguardando seu monitoramento e não executa operações nem desconta estoque.

O envio manual usa a mesma trava por fazenda da sincronização automática, relê o registro local, respeita o autor e a fazenda selecionada e mantém o recibo após confirmação. A mensagem de bloqueio anterior não afirma que a conta permanece bloqueada.

Para recuperar um registro real, abrir a versão atualizada no mesmo navegador ou instalação e na mesma conta que criou a pendência; acessar **Meus lançamentos não enviados** e usar o botão de reenvio. Não limpar dados, desinstalar ou trocar de endereço para recuperar a fila local. A cópia exportada é uma proteção adicional e não confirma envio.

Publicação do servidor: migração aditiva `20261209100000_resume_approved_device.sql`, sem alteração de registros agrícolas ou políticas RLS. O ponto anterior está na tag `agrigest-antes-correcao-acesso-sergio-2026-12-09`. Restauração do servidor: voltar primeiro ao frontend anterior e então remover somente a nova função; nunca remover registros ou aprovações para desfazer essa correção.

Validação: testes de banco isolado de aprovação, revogação e readmissão; testes de reenvio e isolamento de conta/fazenda; navegador com IndexedDB real, rede interceptada, perda de resposta e PWA offline; telas de 390 e 1366 pixels. As validações sintéticas não enviam lançamentos ou convites para usuários reais.
