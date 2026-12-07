import test from 'node:test';
import assert from 'node:assert/strict';
import {decimalInput,decimalMultiply,decimalAdd,inferredRate} from '../src/utils/decimalInput.ts';
import {groupOperationUsage} from '../src/utils/operationStock.ts';
import {readAllRows} from '../src/lib/readAllRows.ts';
import {calculateAreaCost,calculateCostPerHectare,summarizeProductUsage} from '../src/utils/costCalculation.ts';
import {stockDatabase} from './helpers/stockDatabase.mjs';
import {calendarDateRange,dateToInputValue} from '../src/utils/dateHelpers.ts';

test('decimal inputs preserve dot/comma rates and reject malformed values instead of multiplying a dose',()=>{
 for(const text of ['2.4','2,4'])assert.equal(decimalInput(text),2.4);
 assert.equal(decimalInput('0.00005'),.00005);
 assert.equal(decimalInput('3e-8'),.00000003);
 for(const text of ['','2,4,5','2.4.5','2a4','1.234,50','Infinity','1e999'])assert.ok(Number.isNaN(decimalInput(text)),text);
});

test('base-ten quantities avoid microscopic over-consumption, false shortages and residual totals',()=>{
 assert.equal(decimalMultiply(.07,10),.7);assert.equal(decimalMultiply(.07,100),7);
 assert.equal(decimalMultiply(.1,3),.3);assert.equal(decimalMultiply(1e-8,3),3e-8);
 assert.equal(decimalAdd(.1,.2),.3);assert.equal(decimalAdd(.6,.3),.9);assert.equal(inferredRate(.3,3),.1);
 const grouped=groupOperationUsage([{productId:'P',quantity:.1,dose:.1},{productId:'P',quantity:.2,dose:.1}],3);
 assert.equal(grouped[0].quantity,.3);assert.equal(grouped[0].dose,.1);
});

test('calendar filters preserve whole local days and a seven-day week across month/year boundaries',()=>{
 const week=calendarDateRange('week',new Date(2026,11,1));
 assert.equal(dateToInputValue(week.start),'2026-11-29');assert.equal(dateToInputValue(week.end),'2026-12-05');
 const year=calendarDateRange('week',new Date(2027,0,1));
 assert.equal(dateToInputValue(year.start),'2026-12-27');assert.equal(dateToInputValue(year.end),'2027-01-02');
 const day=calendarDateRange('custom',new Date(2026,11,7),'2026-12-07','2026-12-07');
 assert.equal(day.start.getHours(),0);assert.equal(day.end.getHours(),23);assert.ok(new Date(2026,11,7,12)>day.start&&new Date(2026,11,7,12)<day.end);
});

test('complete reads include rows beyond the server default and never return partial data on failure',async()=>{
 const rows=Array.from({length:1257},(_,id)=>({id})),ranges=[];
 const result=await readAllRows({range:async(from,to)=>{ranges.push([from,to]);return{data:rows.slice(from,to+1),error:null};}});
 assert.deepEqual(result.data,rows);assert.deepEqual(ranges,[[0,499],[500,999],[1000,1499]]);
 const error={message:'Network interrupted'};
 const failed=await readAllRows({range:async from=>from===0?{data:rows.slice(0,500),error:null}:{data:null,error}});
 assert.deepEqual(failed,{data:[],error});
});

test('cost per hectare converts acres and square metres including partial applications',()=>{
 const op={operationSize:2000,productsUsed:[{productId:'P',quantity:10,unitPriceSnapshot:10}]};
 assert.equal(calculateAreaCost([op],{size:10000,unit:'squareMeter'},()=>undefined).costPerHectare,100);
 assert.equal(calculateCostPerHectare(op,{size:10000,unit:'squareMeter'},()=>undefined).costPerHectare,500);
 const acre={...op,operationSize:10};
 assert.ok(Math.abs(calculateCostPerHectare(acre,{size:100,unit:'acre'},()=>undefined).costPerHectare-100/(10*.40468564224))<1e-9);
});

test('historical usage retains quantities and snapshot costs after archiving or removing a product',()=>{
 const operations=[{productsUsed:[{productId:'old',quantity:10,unitPriceSnapshot:7,productNameSnapshot:'Produto histórico',unitSnapshot:'kg'},{productId:'missing',quantity:3}]}];
 const result=summarizeProductUsage(operations,()=>undefined);
 assert.equal(result.products.old.totalCost,70);assert.equal(result.products.old.name,'Produto histórico');assert.equal(result.products.old.unit,'kg');
 assert.equal(result.products.missing.quantity,3);assert.equal(result.products.missing.knownQuantity,0);assert.equal(result.hasUnknownCost,true);
});

test('audited edits and deletes reject stale records, preserve evidence and recover repeated deletion acknowledgements',async()=>{
 const {db,id,user,tenant,product,area,season}=await stockDatabase();let key=9000;
 try{
  await db.query("SELECT set_config('test.user',$1,false)",[user]);
  await db.exec('SET ROLE authenticated');
  const payload={area_id:area,season_id:season,type:'pulverizacao',start_date:'2026-12-07',description:'Consumo decimal',operated_by:'Equipe',operation_size:10,products_used:[{productId:product,quantity:decimalMultiply(.07,10),dose:.07}]};
  const created=(await db.query('SELECT write_operation_request($1,$2,$3) result',[id(key++),'create',JSON.stringify(payload)])).rows[0].result;
  assert.equal(Number((await db.query('SELECT quantity_in_stock FROM products WHERE id=$1',[product])).rows[0].quantity_in_stock),99.3);
  await db.query('SELECT write_operation_request($1,$2,$3)',[id(key++),'cancel',JSON.stringify({id:created.id})]);
  assert.equal(Number((await db.query('SELECT quantity_in_stock FROM products WHERE id=$1',[product])).rows[0].quantity_in_stock),100);
  await db.exec('RESET ROLE');
  for(const table of ['machinery','maintenance_types','notes']){
   const record=id(key++),field=table==='notes'?'title':'name';
   await db.query(`INSERT INTO ${table}(id,institution_id,${field}) VALUES($1,$2,'Original')`,[record,tenant]);
   await db.exec('SET ROLE authenticated');
   const mutate=(action,expected,changes={},request=id(key++))=>db.query('SELECT mutate_business_record($1,$2,$3,$4,$5,$6) result',[table,record,action,JSON.stringify(expected),JSON.stringify(changes),request]);
   await mutate('update',{[field]:'Original'},{[field]:'Alterado'});
   await assert.rejects(mutate('delete',{[field]:'Original'}),/RECORD_CONFLICT/);
   const request=id(key++);const first=await mutate('delete',{[field]:'Alterado'},{},request),repeated=await mutate('delete',{[field]:'Alterado'},{},request);
   assert.deepEqual(first.rows,repeated.rows);
   await db.exec('RESET ROLE');
   const events=(await db.query("SELECT before_data FROM record_audit_events WHERE record_id=$1 AND action='DELETE'",[record])).rows;
   assert.equal(events.length,1);assert.equal(events[0].before_data[field],'Alterado');
  }
 }finally{await db.close();}
});
