import test from 'node:test';
import assert from 'node:assert/strict';
import {decimalInput} from '../src/utils/decimalInput.ts';
import {readAllRows} from '../src/lib/readAllRows.ts';
import {calculateAreaCost,calculateCostPerHectare,summarizeProductUsage} from '../src/utils/costCalculation.ts';
import {stockDatabase} from './helpers/stockDatabase.mjs';

test('decimal inputs preserve dot/comma rates and reject malformed values instead of multiplying a dose',()=>{
 for(const text of ['2.4','2,4'])assert.equal(decimalInput(text),2.4);
 assert.equal(decimalInput('0.00005'),.00005);
 for(const text of ['','2,4,5','2.4.5','2a4','1.234,50','Infinity','1e999'])assert.ok(Number.isNaN(decimalInput(text)),text);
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
 const {db,id,user,tenant}=await stockDatabase();let key=9000;
 try{
  await db.query("SELECT set_config('test.user',$1,false)",[user]);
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
