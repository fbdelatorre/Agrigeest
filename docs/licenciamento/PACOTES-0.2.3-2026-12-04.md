# Pacotes 0.2.3 — 04/12/2026

O titular confirmou o teste da política de cancelamento e reativação. Os pacotes desta etapa incluem a contratação real e a tela que distingue acesso pago de renovação, mantendo os identificadores e caminhos de dados do piloto anterior.

## Android

APK: `licensed-android/release.local/android-pilot-8b26e8954a37/AgriGest_Piloto_Android_Real_0.2.3.apk`.

- Identificador `com.agrigest.licensed.pilot`, versão 0.2.3, versionCode 4; atualização do piloto 0.2.2/versionCode 3.
- Mesmo certificado do piloto 0.2.2 e da referência 0.2.0, assinatura v2 verificada.
- SHA-256 `C5FE92694F5E49210C8E564942ADC75783239278507A5AB47EFBD2F670A2B3E9`.
- SDK mínimo 24 e destino 36; build e lint passaram, com zero erros e 30 avisos.
- Projeto Android original conferido por hashes e preservado. O pacote não inclui bancos, dados de usuários ou credenciais administrativas.
- APK de teste assinado com certificado Debug; não é pacote de publicação na Play Store. Esta etapa não executou uma atualização física no celular.

## Windows

A compilação foi enviada somente para `codex/licenciamento-windows-piloto`, commit `750ea16`, run GitHub Actions `47303117564`. A main permanece intacta. O pacote mantém o identificador `com.agrigest.licensed.pilot` e o nome do produto, alterando somente a versão para 0.2.3.

Todas as etapas do run concluíram com sucesso. O artefato `15825239001` foi baixado e seu ZIP conferido contra o digest informado pelo GitHub: `3687c952d7cbbc58fdc32b880b6bddac2dc4126d573e13d01315d3490923a0c8`. A versão, o identificador e o commit internos também foram comparados.

Instalador: `licensed-windows/release.local/47303117564/AgriGest_Piloto_Windows_Real_0.2.3_x64-setup.exe`. SHA-256 `04043682293ACA9DCAD0CA043FC4B691421D8B8C096C858D592587C06B0F3AB4`. A inspeção Authenticode retornou `NotSigned`; o instalador não foi executado neste computador.

A compilação exige TypeScript, testes de licenciamento/cobrança e testes Rust do SQLite nativo antes de gerar o instalador. O instalador não possui certificado de publicação. O bloqueio observado do Controle Inteligente de Aplicativos pode continuar; não desativar as proteções para contorná-lo. A versão web é a alternativa enquanto a assinatura de publicação não estiver concluída.

## Web e comportamento

O endereço web validado permanece https://6b121156ee437df96dd1ab3e--agrigeest.netlify.app. Esse também é o destino fixado para cadastro e recuperação de senha originados nos novos pacotes. URLs anteriores e origens nativas continuam autorizadas no servidor.

A contratação real está habilitada nos novos pacotes. Cancelar a renovação mantém a cobertura paga; reativar dentro dela não exige novo pagamento. Após o vencimento, é necessário novo pagamento. Uma contratação iniciada conscientemente pelo usuário pode gerar cobrança real no Asaas. Os testes e a compilação desta etapa não criaram pedidos, cobranças ou lançamentos agrícolas.

O teste automatizado do frontend embarcado usou somente respostas fictícias e confirmou o projeto HTTPS correto, a exigência de licença e o retorno da senha ao endereço autorizado. O ciclo offline também passou com a contratação habilitada: consulta de estoque/operações carregados, registros de campo persistidos, fila por autor, bloqueios visíveis e sincronização idempotente. Esse teste de frontend usa IndexedDB; não substitui a verificação do SQLite no Windows ou um teste físico Android.

Atualizar o piloto sem desinstalar ou limpar dados. As pendências antigas permanecem na instalação de origem e não são copiadas automaticamente para outro navegador, outra instalação ou outro endereço de homologação. A base e os caminhos nativos de armazenamento não foram migrados nesta etapa.

## Entrega

Central de downloads: https://6b12844849b681dbe244e6dc--agrigeest.netlify.app. Os endereços e arquivos das versões anteriores permanecem disponíveis. Essa publicação foi um deploy separado; o site principal não foi substituído. A central informa explicitamente que a contratação é real e que a assinatura de publicação Windows continua pendente.

Os downloads publicados foram lidos novamente e seus hashes conferidos. Os links, cabeçalhos de download e layout nas larguras de computador/celular passaram na verificação automatizada. A evidência está em `checks.local/licensing-local/latest-multiplatform-delivery.local.json` e no `verification.json` da pasta indicada. Nenhum dos instaladores foi executado durante essa verificação.
