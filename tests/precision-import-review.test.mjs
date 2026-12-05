import test from 'node:test';import assert from 'node:assert/strict';import {utils,write} from 'xlsx';
import {readLabWorkbook,parseLabSheet} from '../src/lib/precisionSpreadsheet.ts';
import {labSampleIndex,labUnitGroup,dimensionlessLabParameter} from '../src/lib/labImportReview.ts';
test('Excel preserves formatted sample references and percent values without a scale error',async()=>{
 const book=utils.book_new(),sheet=utils.aoa_to_sheet([['Amostra','Saturação por bases (%)'],[7,0.2]]);
 sheet.A2.z='0000';sheet.B2.z='0.0%';utils.book_append_sheet(book,sheet,'Laboratório A');
 const bytes=write(book,{type:'array',bookType:'xlsx'}),parsed=await readLabWorkbook(new File([bytes],'laudo.xlsx'));
 assert.equal(parsed.rows[0].reported_code,'0007');assert.equal(parsed.rows[0].unit,'%');assert.equal(parsed.rows[0].value,20);assert.equal(parsed.rows[0].original_value,'20.0%');
});
test('different lab layouts retain method and unit from headings or a separate unit row',()=>{
 const rows=parseLabSheet([['Cód. Amostra','pH (CaCl2)','P','K'],['','','mg/dm³','cmolc/dm³'],['REF-1','5,2','15,5','0,23']],'Laboratório B');
 assert.deepEqual(rows.map(r=>[r.parameter,r.value,r.unit,r.method]),[['pH',5.2,'','CaCl2'],['Fósforo',15.5,'mg/dm³',''],['Potássio',0.23,'cmolc/dm³','']]);
 const other=parseLabSheet([['Sample ID','Analyte','Result','Unit'],['REF-2','P','15.5','mg/kg']],'Other');
 assert.equal(other.length,1);assert.equal(other[0].parameter,'Fósforo');assert.equal(other[0].unit,'mg/kg');
 assert.deepEqual(parseLabSheet([['Referência externa','Teor medido'],['REF-3','15']],'Unknown'),[]);
 assert.notEqual(labUnitGroup(rows[1]),labUnitGroup({...rows[1],unit:'mg/kg'}));
 assert.equal(dimensionlessLabParameter('pH'),true);assert.equal(dimensionlessLabParameter('Fósforo'),false);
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
