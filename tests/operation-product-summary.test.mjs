import test from 'node:test';import assert from 'node:assert/strict';
import {operationProductSummary} from '../src/utils/operationProductSummary.ts';
import {areaInHectares} from '../src/utils/costCalculation.ts';
test('operation summary combines old lots but shows the recorded dose without recalculating or adding rates',()=>{
 const items=[{productId:'p',quantity:600,lotId:'old1',dose:2.4,unitSnapshot:'kg',productNameSnapshot:'Produto X'},
  {productId:'p',quantity:660,lotAllocations:[{lotId:'old2',quantity:660}],dose:2.4,unitSnapshot:'kg',productNameSnapshot:'Produto X'}];
 const before=JSON.stringify(items);
 const [summary]=operationProductSummary(items,()=>undefined);
 assert.deepEqual(summary,{name:'Produto X',unit:'kg',quantity:1260,dosePerHa:2.4});assert.equal(JSON.stringify(items),before);
 assert.equal(operationProductSummary([{...items[0],quantity:999}],()=>undefined)[0].dosePerHa,2.4);
});
test('summary converts recorded area units and keeps distinct rates and product units separate',()=>{
 const getProduct=()=>({name:'Produto',unit:'L'});
 assert.equal(operationProductSummary([{productId:'p',quantity:10,dose:0.0002}],getProduct,areaInHectares(1,'squareMeter'))[0].dosePerHa,2);
 assert.equal(operationProductSummary([{productId:'p',quantity:10,dose:0.40468564224}],getProduct,areaInHectares(1,'acre'))[0].dosePerHa,1);
 const items=[{productId:'p',quantity:10,unitSnapshot:'kg'},{productId:'p',quantity:2,unitSnapshot:'L'}];
 assert.equal(operationProductSummary(items,getProduct,5).length,2);
 assert.equal(operationProductSummary(items,getProduct,0)[0].dosePerHa,null);
 assert.equal(operationProductSummary(items,getProduct,NaN)[0].dosePerHa,null);
 assert.equal(operationProductSummary([{productId:'p',quantity:10}],getProduct)[0].dosePerHa,null);
 assert.equal(operationProductSummary([{productId:'p',quantity:10,dose:0}],getProduct)[0].dosePerHa,0);
 assert.deepEqual(operationProductSummary([{productId:'p',quantity:10,dose:2},{productId:'p',quantity:5,dose:1}],getProduct).map(p=>p.dosePerHa),[2,1]);
});
