import test from 'node:test';import assert from 'node:assert/strict';import {utils,write} from 'xlsx';
import {readLabWorkbook,parseLabSheet} from '../src/lib/precisionSpreadsheet.ts';
import {labSampleIndex,labUnitGroup,labMatchKey,labDepthMismatch,dimensionlessLabParameter} from '../src/lib/labImportReview.ts';
test('Excel preserves formatted sample references and percent values without a scale error',async()=>{
 const book=utils.book_new(),sheet=utils.aoa_to_sheet([['Amostra','Saturação por bases (%)'],[7,0.2]]);
 sheet.A2.z='0000';sheet.B2.z='0.0%';utils.book_append_sheet(book,sheet,'Laboratório A');
 const bytes=write(book,{type:'array',bookType:'xlsx'}),parsed=await readLabWorkbook(new File([bytes],'laudo.xlsx'));
 assert.equal(parsed.rows[0].reported_code,'0007');assert.equal(parsed.rows[0].unit,'%');assert.equal(parsed.rows[0].value,20);assert.equal(parsed.rows[0].original_value,'20.0%');
});

test('merged unit bands retain every numeric result and distinguish paired measurements and extraction methods',async()=>{
 const book=utils.book_new(),sheet=utils.aoa_to_sheet([
  ['Nº Amostra','Descrição da Amostra','Profun didade','pH CaCl2','K+','S','K+','Ca2+','Cu','Zn'],
  ['','','','','mg/dm³','','cmol/dm³','','mg/dm³ (DTPA)',''],
  ['LAB-A','PONTO 01','0-20',5.8,78,4.3,.2,2.6,1.7,2.9],
  ['LAB-B','PONTO 01','20-40','ns',0,'ns',0,1.5,'ns','ns'],
 ]);sheet['!merges']=[{s:{r:1,c:4},e:{r:1,c:5}},{s:{r:1,c:6},e:{r:1,c:7}},{s:{r:1,c:8},e:{r:1,c:9}}];utils.book_append_sheet(book,sheet,'Laboratório independente');
 const r=await readLabWorkbook(new File([write(book,{type:'array',bookType:'xlsx'})],'exemplo-sintetico.xlsx'));
 const rows=r.rows.filter(r=>r.reported_code==='LAB-A');assert.equal(rows.length,7);assert.deepEqual(rows.map(r=>r.value),[5.8,78,4.3,.2,2.6,1.7,2.9]);
 assert.deepEqual(rows.map(r=>[r.parameter,r.unit,r.method]),[['pH','','CaCl2'],['Potássio','mg/dm³',''],['Enxofre','mg/dm³',''],['Potássio','cmol/dm³',''],['Cálcio','cmol/dm³',''],['Cobre','mg/dm³','DTPA'],['Zinco','mg/dm³','DTPA']]);
 assert.equal(rows[0].sample_depth,'0-20');assert.equal(rows[0].sample_description,'PONTO 01');assert.equal(rows[0].original_parameter,'pH CaCl2');
 assert.equal(r.rows.filter(r=>r.result_kind==='not_analyzed').length,4);assert.equal(r.rows.filter(r=>r.reported_code==='LAB-B'&&r.value===0).length,2);
});

test('unknown layouts remain available for explicit mapping and unknown units require review',async()=>{
 const book=utils.book_new();utils.book_append_sheet(book,utils.aoa_to_sheet([['','mg/kg'],['External reference','Custom analyte'],['REF-X',12.5]]),'Novo laboratório');
 const r=await readLabWorkbook(new File([write(book,{type:'array',bookType:'xlsx'})],'novo.xlsx'));assert.equal(r.rows.length,0);assert.equal(r.sheets.length,1);assert.equal(r.warnings.length,1);
 const mapped=parseLabSheet(r.sheets[0].rows,r.sheets[0].name,r.sheets[0].numericValues,{headerRow:1,codeColumn:0,layout:'wide',valueColumns:[1],unitRow:0});assert.equal(mapped[0].value,12.5);assert.equal(mapped[0].unit,'mg/kg');assert.match(mapped[0].source,/linha 3, coluna 2/);
 const long=parseLabSheet([['Identifiant','Substance','Mesure','Mesure unité'],['REF-X','P','3,5','mg kg-1']],'Lab francês',undefined,{headerRow:0,codeColumn:0,layout:'long',parameterColumn:1,valueColumn:2,unitColumn:3});assert.equal(long[0].unit,'mg kg-1');assert.equal(long[0].value,3.5);
 assert.equal(parseLabSheet([['Código','P (mg/kg)','K'],['REF-X','1','2']],'Lab')[1].unit,'','never fill a blank unit from a previous unmerged column');
});

test('ambiguous textual separators and detection limits never silently become exact numbers',()=>{
 const sheet=[['Amostra','P (mg/kg)'],['X','1.234'],['Y','1,234e2'],['Z','<0,1'],['ZERO','0']];
 const automatic=parseLabSheet(sheet,'CSV');assert.equal(automatic[0].value,null);assert.equal(automatic[0].result_kind,'ambiguous_number');assert.equal(automatic[1].value,null);assert.equal(automatic[2].value,null);assert.equal(automatic[2].result_kind,'censored');assert.equal(automatic[3].value,0);
 const comma=parseLabSheet(sheet,'CSV',undefined,{headerRow:0,codeColumn:0,layout:'wide',valueColumns:[1],decimal:'comma'});assert.equal(comma[0].value,1234);assert.equal(comma[1].value,123.4);
 const dot=parseLabSheet(sheet,'CSV',undefined,{headerRow:0,codeColumn:0,layout:'wide',valueColumns:[1],decimal:'dot'});assert.equal(dot[0].value,1.234);assert.equal(dot[1].value,123400);
});

test('hidden sheets and repeated blocks cannot silently mix different units',async()=>{
 const book=utils.book_new();utils.book_append_sheet(book,utils.aoa_to_sheet([['Amostra','P'],['','mg/kg'],['X',2],['Amostra','P'],['','%'],['Y',3]]),'Blocos');utils.book_append_sheet(book,utils.aoa_to_sheet([['Amostra','P (mg/kg)'],['X',999]]),'Auxiliar');book.Workbook={Sheets:[{name:'Blocos',Hidden:0},{name:'Auxiliar',Hidden:1}]};
 const r=await readLabWorkbook(new File([write(book,{type:'array',bookType:'xlsx'})],'blocos.xlsx'));assert.deepEqual(r.rows.map(r=>r.value),[2]);assert.ok(r.warnings.some(w=>/oculta/.test(w)));assert.ok(r.warnings.some(w=>/bloco/.test(w)));
 const second=parseLabSheet(r.sheets[0].rows,'Blocos',r.sheets[0].numericValues,{headerRow:3,codeColumn:0,layout:'wide',valueColumns:[1],unitRow:4});assert.equal(second[0].unit,'%');assert.equal(second[0].value,3);assert.match(second[0].source,/linha 6/);
});

test('sample review keys separate repeated point names, depths and laboratory sheets',()=>{
 const row={reported_code:'PONTO-01',parameter:'P',unit:'mg/kg',method:'',material:'',source:'Lab A: linha 3',sample_description:'Ponto 01',sample_depth:'0-20 cm'};
 assert.notEqual(labMatchKey(row),labMatchKey({...row,sample_depth:'20-40 cm'}));assert.notEqual(labMatchKey(row),labMatchKey({...row,source:'Lab B: linha 3'}));
 assert.notEqual(labUnitGroup(row),labUnitGroup({...row,source:'Lab B: linha 3'}));assert.equal(labDepthMismatch(row.sample_depth,{depth_from_cm:20,depth_to_cm:40}),true);assert.equal(labDepthMismatch(row.sample_depth,{depth_from_cm:0,depth_to_cm:20}),false);assert.equal(labDepthMismatch('0-20',{depth_from_cm:20,depth_to_cm:40}),false,'do not assume the unit of an unspecified depth');
});

test('nested charge notation, encoding and textual pH methods retain their original meaning',async()=>{
 const row=parseLabSheet([['Amostra','Ca (cmol(c)/dm³)','pH (CaCl2)'],['X','2,3','5,7']],'Lab')[0];assert.equal(row.parameter,'Cálcio');assert.equal(row.unit,'cmol(c)/dm³');assert.equal(row.value,2.3);assert.equal(row.original_parameter,'Ca (cmol(c)/dm³)');
 const text='Amostra;Fósforo (mg/kg)\nX;2,4',latin=await readLabWorkbook(new File([Buffer.from(text,'latin1')],'latin.csv'));assert.equal(latin.rows[0].parameter,'Fósforo');assert.equal(latin.rows[0].value,2.4);
 const utf16=await readLabWorkbook(new File([Buffer.concat([Buffer.from([255,254]),Buffer.from(text,'utf16le')])],'utf16.csv'));assert.equal(utf16.rows[0].parameter,'Fósforo');assert.equal(utf16.rows[0].value,2.4);
});
test('different lab layouts retain method and unit from headings or a separate unit row',()=>{
 const rows=parseLabSheet([['Cód. Amostra','pH (CaCl2)','P','K'],['','','mg/dm³','cmolc/dm³'],['REF-1','5,2','15,5','0,23']],'Laboratório B');
 assert.deepEqual(rows.map(r=>[r.parameter,r.value,r.unit,r.method]),[['pH',5.2,'','CaCl2'],['Fósforo',15.5,'mg/dm³',''],['Potássio',0.23,'cmolc/dm³','']]);
 const other=parseLabSheet([['Sample ID','Analyte','Result','Unit'],['REF-2','P','15.5','mg/kg']],'Other');
 assert.equal(other.length,1);assert.equal(other[0].parameter,'Fósforo');assert.equal(other[0].unit,'mg/kg');
 assert.deepEqual(parseLabSheet([['Referência externa','Teor medido'],['REF-3','15']],'Unknown'),[]);
 assert.notEqual(labUnitGroup(rows[1]),labUnitGroup({...rows[1],unit:'mg/kg'}));
 assert.equal(dimensionlessLabParameter('pH'),true);assert.equal(dimensionlessLabParameter('Fósforo'),false);
  for(const parameter of ['Ca/Mg','Mg/Ca','Ca/K','K/Ca','Ca/T','T/Ca','Ca/t','t/Ca','Mg/T','CTC/Ca','Relação Ca / Mg'])assert.equal(dimensionlessLabParameter(parameter),true,parameter);
  const relations=parseLabSheet([['Amostra','Ca/Mg','Mg/Ca','Ca/T','Ca/t'],['X','3,5','0,28','0,55','0,7']],'Relações');assert.deepEqual(relations.map(r=>[r.value,r.unit]),[[3.5,''],[.28,''],[.55,''],[.7,'']]);
});
test('Excel grouping and display rounding never reinterpret the numeric cell value',async()=>{
 for(const bookType of ['xlsx','biff8']){
  const book=utils.book_new(),sheet=utils.aoa_to_sheet([[],[],['Amostra','P (mg/kg)','K (mg/kg)'],['AG-01',1000,12.3456]]);
  sheet.B4.z='#,##0';sheet.C4.z='0.00';utils.book_append_sheet(book,sheet,'Laudo');
  const parsed=await readLabWorkbook(new File([write(book,{type:'array',bookType})],bookType==='xlsx'?'lab.xlsx':'lab.xls'));
  assert.equal(parsed.rows[0].value,1000);assert.equal(parsed.rows[0].original_value,'1,000');assert.equal(parsed.rows[1].value,12.3456);assert.equal(parsed.rows[1].original_value,'12.35');
  assert.match(parsed.rows[0].source,/linha 4/);
 }
});
test('sample codes are matched only when unique and never by a coincident name or field',()=>{
 const a={id:'a',code:'AG-1',lab_code:'REF',label:'Primeira',area_id:'field1'},b={id:'b',code:'AG-2',lab_code:'REF',label:'Segunda',area_id:'field2'};
 const index=labSampleIndex([a,b]);assert.equal(index.unique.get('AG-1').id,'a');assert.equal(index.unique.has('REF'),false);assert.equal(index.ambiguous.has('REF'),true);
 assert.equal(labSampleIndex([{...a,lab_code:'ag-1'}]).unique.get('AG-1').id,'a');assert.equal(index.unique.has('Primeira'),false);
});
