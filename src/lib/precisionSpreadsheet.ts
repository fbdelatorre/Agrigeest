export type LabRow = {
  reported_code: string; parameter: string; original_value: string; value: number | null;
  unit: string; method: string; material: string; source: string;
  original_parameter?: string;
  sample_description?: string; sample_depth?: string; sample_area?: string; source_sheet?: string;
  result_kind?: 'not_analyzed' | 'censored' | 'ambiguous_number';
};
const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g,' ').trim();
export type LabMapping={headerRow:number;codeColumn:number;layout:'wide'|'long';parameterColumn?:number;valueColumn?:number;unitColumn?:number;methodColumn?:number;materialColumn?:number;unitRow?:number;valueColumns?:number[];decimal?:'auto'|'comma'|'dot'};
export type LabSheet={name:string;rows:string[][];numericValues?:Map<string,number>;hidden?:boolean};
const sampleHeader=/^(?:(?:codigo|cod\.?|id|numero)\s*(?:da\s*)?amostra|amostra|sample(?:[ _-](?:id|code|number))?|codigo|identificacao(?: da amostra)?|referencia da amostra|n[º°o.]?\s*(?:da\s*)?amostra)$/;
const names = new Map(Object.entries({
  ph: 'pH', p: 'Fósforo', phosphorus: 'Fósforo', fosforo: 'Fósforo', k: 'Potássio', potassium: 'Potássio',
  potassio: 'Potássio', ca: 'Cálcio', calcium: 'Cálcio', calcio: 'Cálcio', mg: 'Magnésio', magnesium: 'Magnésio', magnesio: 'Magnésio',
  mo: 'Matéria orgânica', 'organic matter': 'Matéria orgânica',
  n: 'Nitrogênio', nitrogen: 'Nitrogênio', nitrogenio: 'Nitrogênio',
  aluminio: 'Alumínio', 'h+al': 'H+Al', 'materia organica': 'Matéria orgânica', carbono: 'Carbono',
  s: 'Enxofre', enxofre: 'Enxofre', b: 'Boro', boro: 'Boro', zn: 'Zinco', zinco: 'Zinco',
  cu: 'Cobre', cobre: 'Cobre', fe: 'Ferro', ferro: 'Ferro', mn: 'Manganês', manganes: 'Manganês',
  pratylenchus: 'Pratylenchus', meloidogyne: 'Meloidogyne', heterodera: 'Heterodera', rotylenchulus: 'Rotylenchulus',
  ctc: 'CTC', 'saturacao por bases': 'Saturação por bases', 'saturacao por aluminio': 'Saturação por alumínio',
  'm.o.':'Matéria orgânica','c.o.':'Carbono','k+':'Potássio','ca2+':'Cálcio','mg2+':'Magnésio','al3+':'Alumínio','na+':'Sódio',al:'Alumínio',na:'Sódio',
  'v%':'Saturação por bases','m%':'Saturação por alumínio',
}));
export { standardParameters as standardLabParameters } from '../../supabase/functions/precision-lab-assist/labels.ts';

export function knownLabUnit(unit: string) {
  const comparable = unit.toLowerCase().normalize('NFKC').replace(/\(c\)/g,'c').replace(/\s/g, '');
  return /^(?:%|ppm|ppb|adimensional|sem_unidade|(?:mmolc?|cmolc?|mol|mg|g|kg|µg|μg|ug|meq)\/(?:dm3|cm3|kg|g|l|ml|100g|ha)|(?:ovos|juvenis|adultos|nematoides|individuos)\/(?:g|100g|cm3|100cm3|200cm3))$/.test(comparable);
}
const unitLike=(value:string)=>knownLabUnit(value)||/^[\p{L}µμ]+[0-9^⁻−-]*\s*(?:\/[\p{L}\d\s³²^⁻−-]+|[\s.·]+[\p{L}]+\s*\^?[-−⁻]\d+)$/u.test(value.trim());
function headingParts(heading:string){
 const stack:string[]=[],parts:[string,string][]=[];let start=0;
 for(let index=0;index<heading.length;index++){const character=heading[index];if(character==='('||character==='['){if(!stack.length)start=index;stack.push(character);}else if(character===')'||character===']'){const opening=stack.pop();if(opening!==(character===')'?'(':'['))return [];if(!stack.length)parts.push([heading.slice(start,index+1),heading.slice(start+1,index)]);}}
 return stack.length?[]:parts;
}

export function labNumber(input: string,decimal:'auto'|'comma'|'dot'='auto') {
  let text = input.trim().replace(/[\u00a0 ]/g, '');
  if(decimal!=='auto'){
    const sep=decimal==='comma'?',':'.',group=decimal==='comma'?'.':',';
    const escaped=sep==='.'?'\\.':sep,grouped=group==='.'?'\\.':group;
    if(!new RegExp(`^[+-]?(?:\\d+|\\d{1,3}(?:${grouped}\\d{3})+)(?:${escaped}\\d+)?(?:e[+-]?\\d+)?$`,'i').test(text))return null;
    const value=Number(text.split(group).join('').replace(sep,'.'));
    return Number.isFinite(value)&&Math.abs(value)<=1e12?value:null;
  }
  if (!/^[+-]?(?:\d+(?:[.,]\d+)*|[.,]\d+)(?:e[+-]?\d+)?$/i.test(text)) return null;
  if (text.includes(',') && text.includes('.')) {
    const decimal = text.lastIndexOf(',') > text.lastIndexOf('.') ? ',' : '.';
    const grouped = decimal === ',' ? /^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/ : /^[+-]?\d{1,3}(?:,\d{3})+\.\d+$/;
    if (!grouped.test(text)) return null;
    text = decimal === ',' ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  } else {
    if ((text.match(/[.,]/g) ?? []).length > 1) return null;
    text = text.replace(',', '.');
  }
  const value = Number(text);
  return Number.isFinite(value) && Math.abs(value) <= 1e12 ? value : null;
}

function readCsv(text: string) {
  const first = text.split(/\r?\n/).find(line => /amostra|sampl|codigo|código/i.test(line)) ?? text.split(/\r?\n/)[0];
  const delimiter = first.includes(';') ? ';' : first.includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; }
      else if (!field || quoted) quoted = !quoted;
      else field += char;
    } else if (!quoted && (char === delimiter || char === '\n')) {
      row.push(field.trim()); field = '';
      if (row.length > 300) throw new Error('O CSV ultrapassa 300 colunas.');
      if (char === '\n') {
        rows.push(row); row = [];
        if (rows.length > 10000) throw new Error('O CSV ultrapassa 10.000 linhas.');
      }
    } else field += char;
  }
  if (quoted) throw new Error('Aspas incompletas no CSV.');
  if (row.length || field) {
    if (row.length >= 300 || rows.length >= 10000) throw new Error('O CSV ultrapassa o limite de linhas ou colunas.');
    rows.push([...row, field.trim()]);
  }
  return rows;
}

async function readXlsx(data:ArrayBuffer){
 const {default:JSZip}=await import('jszip');const zip=await JSZip.loadAsync(data),paths=Object.values(zip.files).filter(file=>!file.dir);
 const total=paths.reduce((sum,file)=>sum+((file as unknown as{_data?:{uncompressedSize?:number}})._data?.uncompressedSize??Infinity),0);
 if(paths.length>250||total>24000000)throw new Error('A planilha expandida ultrapassa o limite de leitura.');
 if(!zip.file('xl/workbook.xml')||!zip.file('xl/_rels/workbook.xml.rels'))throw new Error('Arquivo XLSX incompleto.');
 return readFormattedWorkbook(data);
}

export function parseLabSheet(rows: string[][], sheet: string, numericValues?:Map<string,number>,mapping?:LabMapping): LabRow[] {
  const aliases = {
    code: sampleHeader,
    parameter: /^(parametro|analito|elemento|parameter|analyte|nutriente|organismo|especie|genero|determinacao|ensaio)$/,
    value: /^(valor|resultado|result|value|populacao|teor|concentracao|concentration)$/,
    unit: /^(unidade|unit|units)$/,
    method: /^(metodo|method|extrator)$/,
    material: /^(material|matriz|material analisado)$/,
  };
  const headerIndex = mapping?.headerRow ?? rows.findIndex(row => row.some(value => aliases.code.test(normalize(value ?? '')))&&row.filter(value=>!!value?.trim()).length>1);
  if (!Number.isInteger(headerIndex)||headerIndex < 0||!rows[headerIndex]) return [];
  const header = rows[headerIndex];
  const column = (key: keyof typeof aliases) => header.findIndex(value => aliases[key].test(normalize(value ?? '')));
  const codeIndex = mapping?.codeColumn??column('code'), parameterIndex = mapping?mapping.layout==='long'?mapping.parameterColumn??-1:-1:column('parameter'), valueIndex = mapping?.valueColumn??column('value');
  if(codeIndex<0||!rows[headerIndex])return [];
  const unitIndex = mapping?.unitColumn??column('unit'), methodIndex = mapping?.methodColumn??column('method'), materialIndex = mapping?.materialColumn??column('material');
  const descriptionIndex=header.findIndex(v=>/^(descricao(?: da amostra)?|sample description|sample name|ponto)$/.test(normalize(v)));
  const depthIndex=header.findIndex(v=>/^(?:profundidade|depth)(?:\([^)]*\))?$/.test(normalize(v).replace(/\s/g,'')));
  const areaIndex=header.findIndex(v=>/^(talhao|lote|area|field|plot)$/.test(normalize(v)));
  const knownMethod=(value:string)=>/^(?:cacl2|h2o|kcl|agua|water|mehlich[ -]?[123]|resina|icp(?:-oes|-ms)?)$/i.test(normalize(value));
  const firstRow=rows[headerIndex+1]??[],isUnitText=(s:string)=>unitLike(s)||unitLike(s.replace(/\s*\([^)]*\)/g,''));
  const unitRow=mapping?.unitRow!==undefined?rows[mapping.unitRow]:(!firstRow[codeIndex]?.trim()||normalize(firstRow[codeIndex])==='unidade')&&firstRow.some(value=>isUnitText(value??'')||knownMethod(value??''))?firstRow:null;
  const nextHeader=rows.findIndex((row,index)=>index>headerIndex&&(aliases.code.test(normalize(row[codeIndex]??''))||normalize(row[codeIndex]??'')===normalize(header[codeIndex]??'')));
  return rows.slice(headerIndex + 1,nextHeader<0?undefined:nextHeader).flatMap((row, index) => {
    if(row===unitRow)return[];
    const reportedCode = row[codeIndex]?.trim();
    if (!reportedCode||aliases.code.test(normalize(reportedCode))) return [];
    const source = sheet + ': linha ' + (headerIndex + index + 2);
    const result = (label: string, original: string, unit: string, method: string, material: string, column?: number): LabRow => {
      let cleanLabel=label.trim(),parsedMethod=method;
      const explicitMethod=cleanLabel.match(/^(pH|P)\s+(H2O|CaCl2|KCl|Meh(?:lich\s*[123])?|Res(?:ina)?)$/i);
      if(explicitMethod){cleanLabel=explicitMethod[1];parsedMethod=parsedMethod||explicitMethod[2];}
      const parameter = names.get(normalize(cleanLabel)) ?? cleanLabel;
      const raw=numericValues?.get(`${headerIndex+index+1}:${column??valueIndex}`);
      const percent=original.trim().endsWith('%');
      const numberText=percent?original.trim().slice(0,-1):original;
      const ambiguous=raw===undefined&&(!mapping?.decimal||mapping.decimal==='auto')&&/^[+-]?[1-9]\d{0,2}[.,]\d{3}$/.test(numberText.trim().split(/[eE]/)[0]);
      const parsed=ambiguous?null:percent?(!unit||unit==='%'?raw===undefined?labNumber(numberText,mapping?.decimal):raw*100:null):raw??labNumber(original,mapping?.decimal);
      const value=parsed!==null&&Number.isFinite(parsed)&&Math.abs(parsed)<=1e12?parsed:null;
      return {
        reported_code: reportedCode, parameter, ...(parameter !== label.trim() ? { original_parameter: label.trim() } : {}),
        original_value:original,value,unit:percent&&!unit?'%':unit,method:parsedMethod,material,
        ...(descriptionIndex>=0&&row[descriptionIndex]?.trim()?{sample_description:row[descriptionIndex].trim()}:{}),
        ...(depthIndex>=0&&row[depthIndex]?.trim()?{sample_depth:row[depthIndex].trim()}:{}),
        ...(areaIndex>=0&&row[areaIndex]?.trim()?{sample_area:row[areaIndex].trim()}:{}),
        ...(ambiguous?{result_kind:'ambiguous_number' as const}:/^(?:ns|n\/?a|n\.?s\.?|nao (?:analisado|solicitado|determinado)|not (?:tested|analy[sz]ed)|-+)$/i.test(normalize(original))?{result_kind:'not_analyzed' as const}:/^[<>≤≥]/.test(original.trim())?{result_kind:'censored' as const}:{}),
        source: column === undefined ? source : `${source}, coluna ${column + 1}`,
      };
    };
    if (parameterIndex >= 0 && valueIndex >= 0) {
      if (!row[parameterIndex]?.trim()) return [];
      return [result(row[parameterIndex], row[valueIndex] ?? '', row[unitIndex] ?? '', row[methodIndex] ?? '', row[materialIndex] ?? '')];
    }
    return header.flatMap((heading, i) => {
      if (!heading || i === codeIndex || i === unitIndex || i === methodIndex || i === materialIndex || i===descriptionIndex||i===depthIndex||i===areaIndex||!row[i]?.trim() ||
        (mapping?.valueColumns&&!mapping.valueColumns.includes(i))||
        /^(talhao|lote|area|fazenda|data(?: da coleta| de coleta)?|safra|profundidade|observacoes?|identificador|status|cultura|laboratorio|tipo de solo|clas\.? textura|classificacao textural)$/i.test(normalize(heading))) return [];
      const parts=headingParts(heading);
      const unitPart=parts.find(part=>unitLike(part[1])),methodPart=parts.find(part=>knownMethod(part[1]));
      const annotation=parts.filter(part=>part!==unitPart&&part!==methodPart).map(part=>part[1]).join('; ');
      const label=names.has(normalize(heading))?heading:parts.reduce((label,part)=>label.replace(part[0],''),heading).replace(/\s*%$/,'').trim();
      const subheading=unitRow?.[i]??'';
      const subParts=subheading.match(/^(.+?)\s*\(([^)]+)\)$/),subUnit=subParts&&unitLike(subParts[1].trim())?subParts[1].trim():unitLike(subheading)?subheading:'';
      const value=result(label||heading,row[i],unitPart?.[1]??(subUnit||(heading.trim().endsWith('%')?'%':row[unitIndex]??'')),methodPart?.[1]??(subParts&&subUnit?subParts[2]:knownMethod(subheading)?subheading:row[methodIndex]||annotation),row[materialIndex]??'',i);
      return [{...value,original_parameter:heading.trim()}];
    });
  });
}

export async function readLabWorkbook(file: File) {
  if (file.size < 1 || file.size > 2000000) throw new Error('Selecione um laudo de até 2 MB.');
  const data = await file.arrayBuffer();
  const sheets: LabSheet[] = /\.xlsx$/i.test(file.name) ? await readXlsx(data)
    : /\.xls$/i.test(file.name) ? await readLegacyXls(data)
    : /\.csv$/i.test(file.name) ? [{ name: 'CSV', rows: readCsv(decodeCsv(data)) }]
      : (() => { throw new Error('Selecione Excel XLS, XLSX ou CSV.'); })();
  const rows = sheets.filter(sheet=>!sheet.hidden).flatMap(sheet => parseLabSheet(sheet.rows, sheet.name,sheet.numericValues));
  const warnings=sheets.flatMap(sheet=>sheet.hidden?[`A aba “${sheet.name}” está oculta e não entrou na leitura automática. Se necessário, selecione-a na configuração.`]:!parseLabSheet(sheet.rows,sheet.name,sheet.numericValues).length?[`A aba “${sheet.name}” não teve resultados reconhecidos. Confira se contém dados e configure sua leitura quando necessário.`]:[]);
  for(const sheet of sheets)if(sheet.rows.filter(row=>row.some(label=>sampleHeader.test(normalize(label)))).length>1)warnings.push(`A aba “${sheet.name}” pode conter mais de um bloco. Confira os resultados; configure e importe cada bloco separadamente, mudando a linha dos títulos.`);
  if (rows.length > 2000) throw new Error('O laudo contém mais de 2.000 resultados. Divida o arquivo.');
  let binary = '';
  const bytes = new Uint8Array(data);
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return { rows, original: btoa(binary), sheets,warnings };
}

function decodeCsv(data:ArrayBuffer){const bytes=new Uint8Array(data);if(bytes[0]===255&&bytes[1]===254)return new TextDecoder('utf-16le').decode(data);if(bytes[0]===254&&bytes[1]===255)return new TextDecoder('utf-16be').decode(data);try{return new TextDecoder('utf-8',{fatal:true}).decode(data);}catch{return new TextDecoder('windows-1252').decode(data);}}

async function readLegacyXls(data: ArrayBuffer) {
  const magic = [208, 207, 17, 224, 161, 177, 26, 225];
  if (!magic.every((byte, index) => new Uint8Array(data)[index] === byte)) throw new Error('Arquivo XLS inválido ou formato Excel antigo sem contêiner OLE.');
  return readFormattedWorkbook(data);
}

// Preserve Excel display formats (sample references such as 0007, percent cells,
// decimals). Reading cached values never evaluates spreadsheet formulas/macros.
async function readFormattedWorkbook(data:ArrayBuffer){
  const { read, utils } = await import('xlsx');
  const workbook = read(data, { type: 'array', sheetRows: 10001, cellHTML: false, cellFormula: false, cellStyles: false });
  if (workbook.SheetNames.length > 40) throw new Error('O arquivo ultrapassa 40 abas.');
  let cells = 0;
  return workbook.SheetNames.map(name => {
    const sheet = workbook.Sheets[name];
    if (!sheet['!ref']) return { name, rows: [] };
    const range = utils.decode_range(sheet['!ref']);
    if (range.e.r >= 10000 || range.e.c >= 300) throw new Error('A aba ultrapassa o limite de 10.000 linhas ou 300 colunas.');
    cells += (range.e.r + 1) * (range.e.c + 1);
    if (cells > 400000) throw new Error('O arquivo XLS ultrapassa o limite de 400.000 células.');
    const rows=utils.sheet_to_json<string[]>(sheet,{header:1,raw:false,defval:'',range:{s:{r:0,c:0},e:range.e},blankrows:true});
    // Only explicit merged unit/method labels are propagated. Never fill a blank
    // unit from an unrelated preceding column, or repeat a merged result value.
    for(const merge of sheet['!merges']??[]){
      const label=rows[merge.s.r]?.[merge.s.c]??'',unitLabel=label.replace(/\s*\([^)]*\)/g,'').trim();
      if(merge.s.r===merge.e.r&&unitLike(unitLabel))for(let c=merge.s.c;c<=merge.e.c;c++)if(!rows[merge.s.r][c])rows[merge.s.r][c]=label;
    }
    const numericValues=new Map<string,number>();
    for(let row=0;row<=range.e.r;row++)for(let column=0;column<=range.e.c;column++){
      const cell=sheet[utils.encode_cell({r:row,c:column})];
      if(cell?.t==='n'&&typeof cell.v==='number')numericValues.set(row+':'+column,cell.v);
    }
    return {name,rows,numericValues,hidden:!!workbook.Workbook?.Sheets?.find(s=>s.name===name)?.Hidden};
  });
}
