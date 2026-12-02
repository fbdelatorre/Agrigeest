# Piloto Android real — 02/12/2026

APK de teste 0.2.0 preparado para validar o acesso com licença e a persistência offline no celular. Não é uma versão para publicação na Play Store. O teste físico permanece pendente.

## Entrega

- Página: https://6b10725c30fae2295d7df2f7--agrigeest.netlify.app
- Arquivo local: `licensed-android/release.local/android-pilot-4cbb8d80cacd/AgriGest_Piloto_Android_Real_0.2.0.apk`.
- SHA256: `F1CA5739D699B5B8CFD8A8E34ED25BD98715ACE73C6DD5B34A17E2A81403EFED`.
- Identificador: `com.agrigest.licensed.pilot`; nome: **AgriGest Piloto Android**.
- Android mínimo 7 (SDK 24); compilação e destino SDK 36; assinatura APK v2 válida com certificado Android Debug.

O identificador é diferente do aplicativo Android anterior (`com.agrigest.app`). A instalação possui seus próprios dados e ocupa uma vaga de aparelho. As pendências da instalação anterior continuam nela; não são transferidas por este APK.

## Preservação e validação

A preparação copia o projeto Android para uma pasta privada ignorada pelo Git, sem bases de dados, chaves ou configurações privadas. O código Android original foi conferido por SHA256 e permaneceu intacto. O frontend nativo usa a configuração pública do projeto real e a licença já ativada para o Grupo Delatorre. Nenhuma migração ou alteração de registros do Supabase foi executada nesta etapa.

Compilação `assembleDebug` e `lintDebug` concluídas: zero erros de lint e 30 avisos. Foram conferidos identidade, assinatura, permissões, plugin de navegação nativa e ausência de bancos locais e credenciais administrativas no pacote. A página e o APK publicados retornaram HTTP 200; o hash do download coincidiu com o arquivo local. A publicação foi um deploy de teste separado, preservando o site principal e a branch main.

No projeto privado, backup automático foi desabilitado e as regras de extração excluem sessões, identificação e arquivos locais tanto de cópias em nuvem quanto de transferência entre aparelhos. Referência: https://developer.android.com/identity/data/autobackup . Essas regras não foram aplicadas ao aplicativo anterior.

## Teste no celular

1. Instalar o piloto mantendo o aplicativo antigo e seus dados. Caso haja bloqueio de segurança, manter a proteção e registrar a mensagem.
2. Entrar com a conta proprietária habitual. Em **Membros e licença**, autorizar esta instalação e atualizar as permissões.
3. Conferir a validade offline e carregar as páginas com internet. Fechar o aplicativo, retirar a conexão e reabrir; conferir os dados já carregados.
4. Se houver monitoramento ou chuva real a registrar, lançar offline, fechar e reabrir para conferir a persistência. Reconectar e verificar um único envio, na safra e no talhão corretos. Não criar lançamentos fictícios no banco real para testar.

O funcionamento em aparelho físico, a persistência nativa e a sincronização devem ser confirmados nesse teste. Compilação e inspeção do APK não substituem essa validação.

## Reprodução

- `node scripts/prepare-licensed-android.mjs --prepare-only`: prepara uma cópia isolada e sincroniza o Capacitor.
- Compilar na pasta Android privada com o JDK 21 e SDK 36 locais: `gradlew.bat assembleDebug lintDebug --no-daemon --console=plain`. Salvar os relatórios de build, assinatura e inspeção usados pelo coletor.
- `node scripts/collect-licensed-android.mjs --collect-only`: valida e reúne a entrega.
- `node scripts/publish-licensed-android-download.mjs --draft-only`: publica somente a página estática de download em um deploy separado. Exige token privado local do Netlify; não o incluir no Git.

APKs, relatórios, projeto gerado e certificados permanecem em pastas locais ignoradas. O instalador Windows continua sujeito ao bloqueio informado pelo usuário; nenhuma proteção do Windows foi alterada.
