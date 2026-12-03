# Entrega Android, web e Windows 0.2.2 — 03/12/2026

Central única: https://6b116010735a0b4f7c03d0d4--agrigeest.netlify.app

| Plataforma | Entrega | Validação |
| --- | --- | --- |
| Web / PWA | https://6b115d0b93ed291a616a8567--agrigeest.netlify.app | Build, service worker real, reabertura sem rede, ciclo de sincronização e publicação conferidos |
| Android | APK 0.2.2, código 3 | Build e lint, assinatura v2, certificado igual ao piloto anterior, identidade e hash conferidos |
| Windows | Instalador x64 0.2.2 | GitHub Actions, testes Rust/SQLite, empacotamento e digest do artefato aprovados; assinatura Authenticode pendente |

São versões de teste com dados reais e controle de licença. Esta entrega não habilita cobrança comercial, não publica em lojas e não amplia a ativação agrícola para fazendas sem titularidade confirmada.

## Alterações consolidadas

As versões incluem consulta offline de estoque/operações já carregados, monitoramento/recomendação/chuva conforme função, revalidação de cada envio, pendências destacadas por autor, gestão de aparelhos e equipe e escolha de manter ou solicitar redução de cota no desligamento. O processamento financeiro continua separado: pedido de redução não é apresentado como desconto concluído.

Foi corrigido o destino de conta e recuperação de senha nos aplicativos nativos. Agora ele é fixado na PWA licenciada, em vez de depender da versão antiga do site principal. O portal é validado contra endereços próprios e os retornos exatos de login, convite e recuperação foram autorizados no Auth.

O cliente web usa seu próprio endereço como retorno de cadastro por convite. As funções de offline e convites aceitam uma origem adicional exata, preservando a origem web anterior e as origens Android/Tauri. Domínios externos, previews não configurados e credenciais inválidas continuam recusados. Somente `offline-authorization` e `team-invite` foram atualizadas; valores de outras credenciais e código/configuração das demais funções foram conferidos. Nenhuma chave de assinatura ou prova de aparelho foi rotacionada.

## Preservação de instalações

O APK usa `com.agrigest.licensed.pilot` e o mesmo certificado do piloto anterior. A atualização deve ocorrer sem desinstalar ou limpar dados. A versão original `com.agrigest.app` continua separada. Não foi alterado o plugin ou esquema SQLite do Android.

O Windows mantém `com.agrigest.licensed.pilot`, a pasta de dados e o esquema SQLite do piloto. O AgriGest original e o piloto local possuem outros identificadores. O instalador foi gerado e inspecionado, sem execução no computador do usuário nesta etapa.

O endereço web novo possui armazenamento próprio. Ele não recebe automaticamente sessões, identificação de aparelho ou pendências de outras origens; pode precisar de autorização do proprietário. As origens antigas foram preservadas e suas pendências não devem ser apagadas. Os arquivos dos instaladores não incluem dados empresariais ou credenciais administrativas.

## Evidências

- Os 95 testes `.test.mjs` passaram, com concorrência limitada a dois processos. Cobrem dados, estoque, licenciamento, permissões, equipes, aparelhos, pagamentos com serviços fictícios e critérios de publicação.
- A PWA foi testada com service worker real e toda a rede desligada: fechamento/reabertura, persistência, consulta, bloqueio na reconexão, resposta perdida, recibo pelo mesmo ID, dependência monitoramento/recomendação, conflitos e isolamento por autor.
- Cinco cenários do componente de desligamento passaram com servidor fictício. O teste do frontend nativo verificou projeto HTTPS fixo, licença obrigatória e retorno de recuperação correto, sem email real.
- TypeScript do aplicativo e do gestor passou. A verificação publicada da web conferiu hashes, service worker, login móvel sem transbordamento e retorno de senha com requisição interceptada.
- Android: Gradle, assinatura v2, certificado, manifesto, versão e ausência de dados privados conferidos. A compilação física instalada desta versão não foi testada pelo agente.
- Windows: execução GitHub Actions `47103755593`, artefato `15718556015`, commit `5a02d091793a981843858352a72da8cc1f57c053`, branch `codex/licenciamento-windows-piloto`. Todas as etapas passaram, incluindo persistência após reabrir SQLite, isolamento de escopos e descarte condicionado. A execução intermediária 0.2.1 foi substituída pela 0.2.2.
- A central foi testada em computador/celular e todos os arquivos públicos comparados por hash. Nenhum instalador foi executado por esse teste.

## Arquivos e integridade

APK local: `licensed-android/release.local/android-pilot-4bd544bfa1e8/AgriGest_Piloto_Android_Real_0.2.2.apk`.

SHA256: `5E2264F48299F879F8B7E1AF96EEB855EF034D93B15CDD291E39B945E8E79B44`.

Windows local: `licensed-windows/release.local/47103755593/AgriGest_Piloto_Windows_Real_0.2.2_x64-setup.exe`.

SHA256: `B3E70C2CA239C737FB8217915AE2CA35E0ECAAEA4B3DDD24564B54840CB176CB`.

O ZIP baixado do GitHub teve digest `25b5d1d022edea12da58e60fd18244c8bd1496a48d98478b8be342def7af1635`, igual ao fornecido pela API. O instalador foi inspecionado como PE e `Get-AuthenticodeSignature` retornou `NotSigned`.

## Backup e retorno

Foi criada cópia atual em `checks.local/production-backup-2026-11-26/569d88c15a0b`, com permissões privadas. As 98 tabelas foram restauradas em contêiner sem rede/portas e os valores nativos de 91 blocos COPY foram conferidos, incluindo autenticação e precisão geográfica. Os backups anteriores permanecem preservados. Não houve restauração sobre produção.

Ponto de código anterior: tag `agrigest-antes-entrega-multiplataforma-2026-12-03`, commit `ab4e32c`. O código da entrega permanece na branch de teste; a main e o site principal não foram substituídos. Uma nova instalação web não migra a fila de outra origem. Para corrigir um aplicativo instalado, preferir atualização compatível com versão maior, preservando o armazenamento; não forçar downgrade por desinstalação.

Relatórios privados: `latest-licensed-web.local.json`, `latest-licensed-android.local.json`, `latest-licensed-windows.local.json`, `latest-multiplatform-delivery.local.json` e `checks.local/release-validation.local/unit-tests.log`.

## Dependências externas restantes

O instalador Windows ainda não possui assinatura de fornecedor confiável e pode receber o bloqueio já observado. Nenhuma proteção foi desabilitada. A versão web é a alternativa disponível enquanto não houver assinatura adequada ou distribuição por canal de confiança.

Asaas de produção aguarda a chave e os preços definidos pelo titular; cobrança permanece desligada. Publicação em Play Store/Microsoft Store depende das contas, identidades finais e requisitos de assinatura dessas lojas. Esta etapa não comprou serviços, não habilitou cobranças, não enviou emails, não atribuiu novas titularidades e não alterou lançamentos reais.
