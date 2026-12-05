# Agricultura de Precisão: interface e importação de laudos

## Interface

As seis abas possuem navegação responsiva e controles próprios. Satélite usa talhão, data disponível e imagem; intervalo, nuvens, índice alternativo e comparação ficam nas opções adicionais. Filtros laboratoriais, safras, zonas, amostras e resultados não aparecem nem são consultados pela aba de satélite.

O histórico separa índices de satélite de resultados laboratoriais. O clique no índice continua abrindo a imagem do talhão. As chaves de armazenamento existentes foram mantidas. Mapas laboratoriais preservam a visão da fazenda inteira, talhão, parâmetros e camadas; as opções secundárias ficam recolhidas. Coletas mantêm o ponto central e as etiquetas. Zonas mantêm o desenho e o vínculo com talhão/safra.

## Excel, Python e IA

O aplicativo já importa XLS, XLSX e CSV diretamente, usando JavaScript/TypeScript. Não é necessário instalar Python nem contratar IA para os formatos reconhecidos. Um programa Python também poderia realizar a leitura, mas precisaria das mesmas regras de identificação de cabeçalhos, unidades e amostras; não resolveria sozinho a interpretação de qualquer modelo desconhecido.

O vínculo seguro usa o código registrado da amostra. O talhão e a safra vêm dessa coleta, não de uma inferência pelo nome do arquivo. Referências não encontradas ou ambíguas exigem escolha explícita. O arquivo original é preservado pelo importador existente no servidor.

A leitura de Excel preserva referências com zeros à esquerda, percentuais e o número da célula sem confundir separadores de milhar com casas decimais. O texto exibido no laudo permanece como valor original; se ele diferir do número importado por formatação ou arredondamento do Excel, a revisão mostra esse número. Há suporte a formatos comuns com parâmetros em colunas ou em linhas, unidades nos cabeçalhos ou em uma linha separada, além de métodos conhecidos como CaCl2 e Mehlich.

Unidades e métodos de laboratórios diferentes permanecem separados. Não há conversão automática entre mg/kg e mg/dm³, nem entre cmolc/dm³ e mmolc/dm³. Unidades ausentes precisam ser preenchidas (pH pode ser adimensional); unidades não reconhecidas exigem conferência explícita. Nomes de parâmetros podem receber sugestões opcionais de IA, mas ela não escolhe amostra, talhão, valor ou unidade. Nenhuma consulta de IA ocorre automaticamente.

## Limites e validação real

Não é garantida a leitura de qualquer planilha arbitrária: cabeçalhos não identificáveis, modelos transpostos, células mescladas e convenções particulares precisam de adaptador após conferir um arquivo real daquele modelo. Resultados com qualificadores como `<0,05` não viram automaticamente números exatos; exigem tratamento específico. Os limites existentes de tamanho (2 MB), quantidade de resultados (2.000) e leitura de abas/células foram mantidos.

A associação a um laboratório é hoje registrada na amostra e no arquivo original. O servidor existente evita resultados idênticos repetidos para a mesma amostra. Registrar ensaios independentes idênticos da mesma coleta em laboratórios diferentes, com identificação estruturada por laudo, exigiria uma evolução específica do modelo de dados. Esta etapa não altera essa regra nem os resultados já cadastrados.

Para validar a rotina com os laboratórios utilizados pelo produtor, são necessários arquivos representativos de cada modelo. As verificações automatizadas usam arquivos fictícios; nenhuma amostra ou laudo real foi importado durante os testes.

## Verificação e restauração

Os testes automatizados de leitura de Excel, unidades, percentuais, métodos, referências, agrupamento de milhares e isolamento foram aprovados. As seis abas foram verificadas em computador/celular com serviços simulados, inclusive histórico de satélite e importação sem IA. A renderização da imagem colorida foi conferida no mapa real com raster de teste.

Não há migração de banco nesta alteração. Ponto de código anterior: `agrigest-antes-visual-precisao-2026-12-05`. Pacotes preparados como 0.2.7, mantendo identificadores e certificado de atualização Android.
