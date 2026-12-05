export type LabRow = {
  reported_code: string; parameter: string; original_value: string; value: number | null;
  unit: string; method: string; material: string; source: string;
  original_parameter?: string;
};
const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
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
}));
export { standardParameters as standardLabParameters } from '../../supabase/functions/precision-lab-assist/labels.ts';

export function knownLabUnit(unit: string) {
  const comparable = unit.toLowerCase().normalize('NFKC').replace(/\s/g, '');
  return /^(?:%|ppm|ppb|(?:mmolc?|cmolc?|mol|mg|g|kg|µg|μg|ug|meq)\/(?:dm3|cm3|kg|g|l|ml|100g|ha)|(?:ovos|juvenis|adultos|nematoides|individuos)\/(?:g|100g|cm3|100cm3|200cm3))$/.test(comparable);
}

export function labNumber(input: string) {
  let text = input.trim().replace(/[\u00a0 ]/g, '');
  if (!/^[+-]?\d+(?:[.,]\d+)*(?:e[+-]?\d+)?$/i.test(text)) return null;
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

export function parseLabSheet(rows: string[][], sheet: string, numericValues?:Map<string,number>): LabRow[] {
  const aliases = {
    code: /^(?:(?:codigo|cod\.?|id)\s*(?:da\s*)?amostra|amostra|sample(?: id| code| number)?|codigo|identificacao(?: da amostra)?|referencia da amostra|n[º°o.]?\s*(?:da\s*)?amostra)$/,
    parameter: /^(parametro|analito|elemento|parameter|analyte|nutriente|organismo|especie|genero|determinacao|ensaio)$/,
    value: /^(valor|resultado|result|value|populacao|teor|concentracao|concentration)$/,
    unit: /^(unidade|unit|units)$/,
    method: /^(metodo|method|extrator)$/,
    material: /^(material|matriz|material analisado)$/,
  };
  const headerIndex = rows.findIndex(row => row.some(value => aliases.code.test(normalize(value ?? ''))));
  if (headerIndex < 0) return [];
  const header = rows[headerIndex];
  const column = (key: keyof typeof aliases) => header.findIndex(value => aliases[key].test(normalize(value ?? '')));
  const codeIndex = column('code'), parameterIndex = column('parameter'), valueIndex = column('value');
  const unitIndex = column('unit'), methodIndex = column('method'), materialIndex = column('material');
  const knownMethod=(value:string)=>/^(?:cacl2|h2o|kcl|agua|water|mehlich[ -]?[123]|resina|icp(?:-oes|-ms)?)$/i.test(normalize(value));
  const firstRow=rows[headerIndex+1]??[],unitRow=(!firstRow[codeIndex]?.trim()||normalize(firstRow[codeIndex])==='unidade')&&firstRow.some(value=>knownLabUnit(value??'')||knownMethod(value??''))?firstRow:null;
  return rows.slice(headerIndex + 1).flatMap((row, index) => {
    if(index===0&&unitRow)return[];
    const reportedCode = row[codeIndex]?.trim();
    if (!reportedCode) return [];
    const source = sheet + ': linha ' + (headerIndex + index + 2);
    const result = (label: string, original: string, unit: string, method: string, material: string, column?: number): LabRow => {
      const parameter = names.get(normalize(label)) ?? label.trim();
      const raw=numericValues?.get(`${headerIndex+index+1}:${column??valueIndex}`);
      const percent=original.trim().endsWith('%');
      const parsed=percent?(!unit||unit==='%'?raw===undefined?labNumber(original.trim().slice(0,-1)):raw*100:null):raw??labNumber(original);
      const value=parsed!==null&&Number.isFinite(parsed)&&Math.abs(parsed)<=1e12?parsed:null;
      return {
        reported_code: reportedCode, parameter, ...(parameter !== label.trim() ? { original_parameter: label.trim() } : {}),
        original_value:original,value,unit:percent&&!unit?'%':unit,method,material,
        source: column === undefined ? source : `${source}, coluna ${column + 1}`,
      };
    };
    if (parameterIndex >= 0 && valueIndex >= 0) {
      if (!row[parameterIndex]?.trim()) return [];
      return [result(row[parameterIndex], row[valueIndex] ?? '', row[unitIndex] ?? '', row[methodIndex] ?? '', row[materialIndex] ?? '')];
    }
    return header.flatMap((heading, i) => {
      if (!heading || i === codeIndex || i === unitIndex || i === methodIndex || i === materialIndex || !row[i]?.trim() ||
        /^(talhao|area|fazenda|data(?: da coleta| de coleta)?|safra|profundidade|observacoes?|identificador|status|cultura|laboratorio)$/i.test(normalize(heading))) return [];
      const parts=[...heading.matchAll(/[([]([^\])]+)[\])]/g)];
      const unitPart=parts.find(part=>knownLabUnit(part[1])),methodPart=parts.find(part=>knownMethod(part[1]));
      const unclassified=parts.length===1&&!unitPart&&!methodPart?parts[0]:undefined;
      const label=heading.replace(/[([]([^\])]+)[\])]/g,'').trim();
      const subheading=unitRow?.[i]??'';
      return [result(label||heading,row[i],unitPart?.[1]??unclassified?.[1]??(knownLabUnit(subheading)?subheading:row[unitIndex]??''),methodPart?.[1]??(knownMethod(subheading)?subheading:row[methodIndex]??''),row[materialIndex]??'',i)];
    });
  });
}

export async function readLabWorkbook(file: File) {
  if (file.size < 1 || file.size > 2000000) throw new Error('Selecione um laudo de até 2 MB.');
  const data = await file.arrayBuffer();
  const sheets: {name:string;rows:string[][];numericValues?:Map<string,number>}[] = /\.xlsx$/i.test(file.name) ? await readXlsx(data)
    : /\.xls$/i.test(file.name) ? await readLegacyXls(data)
    : /\.csv$/i.test(file.name) ? [{ name: 'CSV', rows: readCsv(new TextDecoder().decode(data)) }]
      : (() => { throw new Error('Selecione Excel XLS, XLSX ou CSV.'); })();
  const rows = sheets.flatMap(sheet => parseLabSheet(sheet.rows, sheet.name,sheet.numericValues));
  if (!rows.length) throw new Error('Nenhum resultado reconhecido. Use um cabeçalho com Amostra e colunas de parâmetros, ou Amostra, Parâmetro e Resultado.');
  if (rows.length > 2000) throw new Error('O laudo contém mais de 2.000 resultados. Divida o arquivo.');
  let binary = '';
  const bytes = new Uint8Array(data);
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return { rows, original: btoa(binary) };
}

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
    const numericValues=new Map<string,number>();
    for(let row=0;row<=range.e.r;row++)for(let column=0;column<=range.e.c;column++){
      const cell=sheet[utils.encode_cell({r:row,c:column})];
      if(cell?.t==='n'&&typeof cell.v==='number')numericValues.set(row+':'+column,cell.v);
    }
    return {name,rows,numericValues};
  });
}
