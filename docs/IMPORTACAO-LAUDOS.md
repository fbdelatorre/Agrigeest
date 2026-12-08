# Importação e conferência de laudos

O arquivo é lido localmente. A confirmação é a única etapa que envia o original e os resultados ao servidor. Ler um exemplo para auditoria não cadastra laudos, coletas nem resultados.

A leitura admite XLSX, XLS e CSV, com uma coluna por parâmetro ou linhas de parâmetro/resultado. Identificadores formatados, valores numéricos do Excel, percentuais, unidades e métodos são preservados. Faixas de unidades só são distribuídas quando o Excel declara a mesclagem. Abas ocultas e blocos adicionais exigem seleção explícita; avisos evitam misturar tabelas de unidades diferentes.

Quando a estrutura não é reconhecida, a pessoa configura a aba, a linha dos títulos, o código e as colunas de resultados. Pode escolher a convenção decimal e a linha das unidades. Reaplicar a configuração gera outra prévia e exige nova conferência dos vínculos. Somente o bloco/aba selecionado entra nessa confirmação; outros podem ser tratados separadamente.

## Coletas existentes

O destino é sempre uma coleta já cadastrada, identificada pelo UUID. Um código só sugere uma coleta automaticamente se for único no conjunto disponível. Nome de ponto, talhão ou arquivo não comprova um vínculo. A identidade de revisão separa códigos iguais em abas, descrições ou profundidades diferentes.

Cada vínculo mostra o talhão, o código, o código do laboratório quando houver, data, tipo, profundidade e safra. Mesmo uma sugestão automática pode ser trocada. A confirmação de cada coleta é obrigatória. Uma profundidade explícita em centímetros que diverge do cadastro bloqueia esse destino; a unidade de uma profundidade sem unidade não é presumida.

## Valores e unidades

Campos não analisados não viram zero. Limites como `<0,1`, classificações textuais e números ambíguos não se tornam valores exatos. A pessoa pode ignorá-los explicitamente ou ajustar a convenção de leitura. O original fica preservado quando uma importação é confirmada.

Relações Ca/Mg, Ca/K, Ca/T, Ca/t e inversas são adimensionais e não exigem unidade. Uma porcentagem explicitamente informada permanece com a escala original. Não há conversão automática entre unidades. Mudar uma unidade já identificada exige confirmar que se trata da correção do rótulo, pois o valor não é convertido.

Unidades, métodos e materiais podem ser conferidos e corrigidos. Alterações ficam restritas ao grupo de parâmetros daquela aba. Um histórico que não pôde ser consultado bloqueia a confirmação. Duplicatas exatas são ignoradas; outro valor para a mesma coleta e medida exige confirmação e não substitui o histórico.

## Segurança e limites

O RPC existente exige permissão operacional de precisão, fazenda atual e coleta pertencente à fazenda. O arquivo original é identificado por hash; a gravação é transacional e os índices impedem repetição das mesmas células/resultados. Nenhuma mudança nas tabelas ou RLS foi necessária para esta revisão.

Limites de leitura: 2 MB por arquivo, 2.000 resultados, 40 abas e limites de dimensões/expansão da planilha. Fórmulas e macros não são executadas. A assistência por IA continua opcional para nomes de parâmetros; não escolhe coleta, valor ou unidade.

Nenhum importador pode deduzir com segurança informações que o laboratório omitiu ou usou de modo ambíguo. A configuração manual e a revisão fazem parte do fluxo, em vez de atribuir silenciosamente uma interpretação.

Testes: `tests/precision-import-review.test.mjs`, `tests/lab-import-audit.browser.mjs`, `tests/precision-pages.browser.mjs` e a suíte de banco isolado em `tests/precision.test.mjs`. Os arquivos de teste são sintéticos.
