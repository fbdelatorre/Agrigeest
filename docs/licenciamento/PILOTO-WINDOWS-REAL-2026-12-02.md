# Piloto Windows com licença real

## Isolamento

Aplicativo de teste `AgriGest Piloto Windows`, versão 0.2.0, identificador `com.agrigest.licensed.pilot`. O identificador, produto e atalho são diferentes do aplicativo original (`com.agrigest.desktop`) e do piloto local (`com.agrigest.operational.pilot`). O SQLite utiliza o diretório de dados do identificador próprio; não abre nem migra o arquivo da instalação anterior.

O título identifica **DADOS REAIS**: este piloto usa Supabase e licença reais e não exige Docker local. Não inclui registros agrícolas, usuários, senha, chave administrativa ou chave privada offline. O arquivo `public-config.json` contém apenas a URL, chave anon pública e chave pública de verificação, validadas pelo build. Cada instalação deve ser aprovada e ocupa uma vaga da licença.

## Preparação e testes

O frontend compilou e a inspeção local conferiu identidade isolada e ausência de credenciais administrativas/identidades pessoais embutidas. O teste de navegador usou respostas fictícias e confirmou conexão exclusivamente com o projeto HTTPS fixado e exigência do gate de licença; nenhum banco real foi acessado pelo teste. Strings de transporte local dormentes fazem parte do código compartilhado, mas não são a configuração ativa.

O armazenamento nativo foi separado em funções internas testáveis sem alterar esquema, nome de arquivo, payload ou consultas SQL. O teste Rust usa um arquivo temporário descartável: preserva pendências após reabrir, separa conta/fazenda, atualiza sem duplicar e só descarta um registro bloqueado e seus dependentes não enviados. A execução Windows desse teste está no workflow; a inspeção de código não é declarada como prova de execução do teste.

O Tauri local foi recusado pelo Controle de Aplicativos. Nenhuma proteção foi desativada e não foi feita reinstalação de dependências para contornar o bloqueio. Usou-se a autorização anterior para compilar via GitHub Actions, na branch exclusiva `codex/licenciamento-windows-piloto`. Main e site principal não foram alterados. O workflow tem `contents: read`, sem segredos de produção, e publica somente o artefato do instalador, checksum e instruções.

## Validação manual após obter o instalador

O instalador é de teste e não tem certificado de assinatura. Se o Windows impedir a instalação/execução, preservar a proteção e informar o bloqueio. Não orientar desativação de Smart App Control/Defender nem apagar dados do aplicativo existente.

Instalar o programa separado, entrar com a conta proprietária e autorizar a nova instalação em Membros e licença. A aprovação do navegador não aprova automaticamente o Windows. Conferir permissões e validade offline, carregar as páginas e testar fechar/abrir sem rede. Um lançamento novo nesse programa pertence ao banco real; não excluir registros reais para teste.

Pendências da instalação antiga permanecem nela. Este piloto valida uma instalação nova e o armazenamento nativo, não a migração da origem anterior. A atualização definitiva só poderá ser tratada após comprovar essa distinção e a preservação dos registros pendentes.

## Estado do build

Execução iniciada: https://github.com/fbdelatorre/Agrigeest/actions/runs/46915031439

Commit do build: `b6d8fff3fdab67525e6eb613d235f7adcd4fe698`. O resultado final, arquivo e SHA-256 serão registrados após a conclusão; o início da execução não representa sucesso do instalador.

## Conclusão do build e download verificado

O Actions concluiu com sucesso. Os logs confirmam dois testes Rust aprovados, incluindo `field_store::tests::pending_survives_reopen_and_scopes_remain_separate`, além das verificações do cliente/licenciamento. O binário de release, o instalador NSIS e a inspeção de isolamento foram aprovados no Windows do GitHub.

Artefato `15623548923`, execução `46915031439`. O ZIP foi baixado pelo conector GitHub e seu SHA-256 comparado ao digest publicado pelo Actions: `430d753934638fc9c69752c3319a5f209a5d5983baf0d4f03abc62d5f8ae36e9`. Foram aceitos somente os quatro arquivos previstos, e o commit, identificador e hash do executável foram conferidos antes de salvar.

Instalador local: `licensed-windows/release.local/46915031439/AgriGest_Piloto_Windows_Real_0.2.0_x64-setup.exe`.

SHA-256 do instalador: `C80928F2296E6E76225A0398B0649A8EAAB4C16D9D6DC8A8C5867FA8F4AE15F9`.

`BUILD-INFO.json`, `SHA256SUMS.txt` e `COMO-TESTAR.txt` estão na mesma pasta, ignorada pelo Git. O instalador não foi executado automaticamente. O teste manual de instalação, aprovação dessa nova instalação e funcionamento offline no computador do usuário continua pendente; o sucesso no CI não foi tratado como esse teste. A main e o site principal permaneceram iguais, e não houve alteração do Supabase nesta etapa.
