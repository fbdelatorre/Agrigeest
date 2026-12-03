# Desligamento, cotas e atualização Android 0.2.1

## Comportamento

A tela de equipe sempre enviava `p_cancel_extra=false`, mantendo a cota adicional no desligamento. Agora, quando a licença possui vagas adicionais, o proprietário escolhe manter a cota ou solicitar o cancelamento de uma cota. A escolha inicial é manter; o servidor continua conferindo se a redução cabe nas vagas ocupadas.

O desligamento preserva conta, autoria e lançamentos e revoga as autorizações daquela licença. Ele é distinto do processamento financeiro: resposta com erro financeiro mostra alerta explícito de que a cota NÃO foi cancelada e não permite concluir que o pagamento foi reduzido. Resposta com solicitação financeira aceita informa que a confirmação do Asaas ainda está pendente. Faturas emitidas são preservadas.

Resposta sem confirmação de remoção não é tratada como sucesso nem encerra a chave local de idempotência. Falha na atualização da lista após uma ação confirmada informa que a alteração foi registrada e orienta atualizar antes de repetir.

O mesmo componente atende equipe de fazenda e consultoria. Os limites continuam sendo quatro usuários incluídos, seis aparelhos para fazenda e cinco para consultoria, mais dois aparelhos por adicional. A cobrança real permanece desligada; se uma redução depender dela e não for aceita, a interface informa a pendência sem prometer um desconto.

## APK entregue

Página: https://6b1158370a1b33f5ed9e92b7--agrigeest.netlify.app

- Versão 0.2.1, código 2, identificador `com.agrigest.licensed.pilot`.
- Arquivo: `licensed-android/release.local/android-pilot-171648e28e0b/AgriGest_Piloto_Android_Real_0.2.1.apk`.
- SHA256: `001500477CA74B76FAB72A9994A29CF532E70644A55615F9C16AA8BE318C3ADB`.
- Certificado comparado com o APK 0.2.0: igual. Identificador igual e código de versão maior, permitindo atualização do piloto existente.
- Instalar como atualização, sem desinstalar nem limpar dados. O AgriGest original possui outro identificador e continua separado.

O projeto Android original foi novamente conferido por hash e preservado. A compilação foi feita numa cópia privada, com os mesmos SDK/JDK e certificado de teste. Não houve mudança no esquema SQLite, no plugin nativo, nos nomes dos arquivos locais ou nos escopos de armazenamento. As configurações de backup/transporte continuam excluindo os dados privados do piloto.

A compilação e `lintDebug` passaram: zero erros e 30 avisos. Assinatura APK v2, identidade, versão, manifesto e ausência de credenciais administrativas/dados empresariais no pacote foram conferidos. O download publicado foi comparado por SHA256 e corresponde ao arquivo local. Trata-se de APK de teste, não de entrega para a Play Store.

O APK inclui também os ajustes de mensagens e de consulta offline já preparados no código. O gestor de reativações continua no endereço separado publicado anteriormente. O site agrícola principal e o permalink web anterior não foram substituídos nesta etapa; a alteração da equipe no código web fica disponível para a próxima publicação controlada. O executável Windows continua dependente da resolução de assinatura já informada, sem alteração de proteções do sistema.

## Testes e preservação

- Sete testes de estoque, permissões, aparelhos, equipes e resultados de remoção aprovados.
- Teste PostgreSQL isolado ampliado: mesmo se a redução financeira falhar, o funcionário é desligado, a conta permanece, o acesso é revogado e a resposta identifica o erro financeiro.
- Cinco cenários do componente real no navegador, com Auth e RPC fictícios: licença sem adicional, manter adicional, falha de cancelamento financeiro, redução enfileirada e falha de atualização da lista.
- Suíte consolidada offline aprovada: 17 testes e o ciclo de abertura, persistência, sincronização, resposta perdida, conflitos e isolamento entre autores. Os testes novos foram acrescentados ao comando consolidado para as próximas verificações.
- TypeScript e verificações de sintaxe aprovados.

Não foram desligados funcionários reais, modificadas cotas reais, enviadas mensagens ou feitas cobranças. Não houve migração, alteração de RLS ou de dados de produção. A verificação desta compilação não executou a instalação física em um Android; a compatibilidade de atualização foi inspecionada no pacote e no certificado, separadamente das confirmações manuais anteriores do usuário.

## Retorno

Código anterior na tag `agrigest-antes-desligamento-cotas-2026-12-03`. O APK anterior, seu certificado e seus relatórios foram preservados. Para corrigir uma atualização instalada, preferir outro APK compatível com código de versão maior; não orientar desinstalação ou limpeza dos dados para fazer downgrade. Pendências locais não devem ser apagadas. A main permaneceu inalterada.
