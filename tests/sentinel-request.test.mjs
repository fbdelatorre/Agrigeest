import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {runInNewContext} from 'node:vm';
import {trueColorEvalscript} from '../supabase/functions/precision-sentinel/processing.ts';

// Run the actual Edge handler with an isolated auth/database boundary. No
// credentials, farm records or Copernicus requests are used by these tests.
const compiled=await build({entryPoints:['supabase/functions/precision-sentinel/handler.ts'],bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'isolated-auth',setup(b){
 b.onResolve({filter:/^npm:/},()=>({path:'auth',namespace:'test'}));
 b.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export const createClient=(...args)=>globalThis.__sentinelTestClient(...args);'}));
}}]});
const {handleSentinelRequest}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const farm='00000000-0000-0000-0000-000000000001',area='00000000-0000-0000-0000-000000000002';
const headers={Origin:'https://agrigeest.netlify.app',Authorization:'Bearer fictitious-session','Content-Type':'application/json','x-application-name':'agrigest','x-agrigest-institution-id':farm,'x-supabase-api-version':'2024-01-01'};
const body=JSON.stringify({action:'catalog',area,from:'2026-12-01',to:'2026-12-05',clouds:20});

test('licensed browser preflight allows every application header',async()=>{
 const names=['authorization','apikey','content-type','x-client-info','x-application-name','x-agrigest-institution-id','x-supabase-api-version'];
 const response=await handleSentinelRequest(new Request('https://edge.test',{method:'OPTIONS',headers:{Origin:headers.Origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':names.join(',')}}));
 assert.equal(response.status,200);
 const allowed=response.headers.get('access-control-allow-headers').split(',').map(x=>x.trim().toLowerCase());
 for(const name of names)assert.ok(allowed.includes(name),name+' must pass browser preflight');
});

test('farm context reaches authenticated RLS and cannot bypass missing boundaries',async()=>{
 const oldDeno=globalThis.Deno;globalThis.Deno={env:{get:()=> 'test-only'}};
 let options,rpcCalls=0;
 globalThis.__sentinelTestClient=(_url,_key,input)=>{options=input;return{auth:{getUser:async()=>({data:{user:{id:'test-user'}},error:null})},rpc:async(name,args)=>{rpcCalls++;assert.equal(name,'precision_satellite_bounds');assert.equal(args.p_area,area);return{data:null,error:null};}};};
 try{
  const response=await handleSentinelRequest(new Request('https://edge.test',{method:'POST',headers,body}));
  assert.equal(response.status,404);assert.equal(rpcCalls,1);
  assert.equal(options.global.headers.Authorization,headers.Authorization);
  assert.equal(options.global.headers['x-agrigest-institution-id'],farm);
  assert.match((await response.json()).error,/limite/);
 }finally{globalThis.Deno=oldDeno;delete globalThis.__sentinelTestClient;}
});

test('invalid farm and unauthenticated calls stop before database or satellite access',async()=>{
 globalThis.__sentinelTestClient=()=>{throw Error('Unexpected database access');};
 try{
  const invalid=await handleSentinelRequest(new Request('https://edge.test',{method:'POST',headers:{...headers,'x-agrigest-institution-id':'invalid'},body}));
  assert.equal(invalid.status,400);
  const anonymous=await handleSentinelRequest(new Request('https://edge.test',{method:'POST',headers:{Origin:headers.Origin},body}));
  assert.equal(anonymous.status,401);
 }finally{delete globalThis.__sentinelTestClient;}
});

test('RGB renders visible bands in red/green/blue order and retains clouds',()=>{
 const script=trueColorEvalscript();
 const pixel=sample=>Array.from(runInNewContext(script+';evaluatePixel(sample)',{sample}));
 const setup=runInNewContext(script+';setup()');
 assert.deepEqual(Array.from(setup.input[0].bands),['B04','B03','B02','dataMask']);
 assert.equal(setup.output.sampleType,'UINT8');
 assert.deepEqual(pixel({B04:.2,B03:.1,B02:0,dataMask:1,SCL:9}),[127.5,63.75,0,255]);
 assert.deepEqual(pixel({B04:2,B03:-1,B02:.4,dataMask:1}),[255,0,255,255]);
 assert.deepEqual(pixel({B04:1,B03:1,B02:1,dataMask:0}),[0,0,0,0]);
});

test('RGB inspection requests a georeferenced PNG without vegetation statistics',async()=>{
 const oldDeno=globalThis.Deno,oldFetch=globalThis.fetch;
 globalThis.Deno={env:{get:()=> 'test-only'}};
 const bounds={width:2,height:3,srid:32722,bbox:[0,0,20,30],geometry:{type:'Polygon',coordinates:[]},projected:{type:'Polygon',coordinates:[]},corners:[[0,1],[1,1],[1,0],[0,0]]};
 globalThis.__sentinelTestClient=()=>({auth:{getUser:async()=>({data:{user:{id:'rgb-user'}},error:null})},rpc:async()=>({data:bounds,error:null})});
 const calls=[];
 globalThis.fetch=async(url,options)=>{
  calls.push(String(url));
  if(String(url).includes('openid-connect'))return Response.json({access_token:'fake-upstream-token',expires_in:60});
  if(String(url).endsWith('/catalog/v1/search'))return Response.json({features:[{id:'scene',properties:{datetime:'2026-12-01T14:00:00.000Z','eo:cloud_cover':10}}]});
  assert.ok(String(url).endsWith('/process/v1'));
  const payload=JSON.parse(options.body);assert.equal(payload.output.width,2);assert.equal(payload.output.height,3);
  assert.equal(payload.evalscript,trueColorEvalscript());assert.deepEqual(payload.input.bounds.geometry,bounds.projected);
  return new Response(new Uint8Array([137,80,78,71]),{headers:{'Content-Type':'image/png'}});
 };
 try{
  const response=await handleSentinelRequest(new Request('https://edge.test',{method:'POST',headers,body:JSON.stringify({action:'inspect',area,time:'2026-12-01T14:00:00.000Z',index:'RGB',clouds:20})}));
  assert.equal(response.status,200);const result=await response.json();
  assert.equal(result.index,'RGB');assert.equal(result.statistics,null);assert.equal(result.valid,null);
  assert.equal(result.imagery.url,'data:image/png;base64,iVBORw==');assert.deepEqual(result.imagery.corners,bounds.corners);
  assert.equal(calls.some(url=>url.includes('statistics')),false);
 }finally{globalThis.Deno=oldDeno;globalThis.fetch=oldFetch;delete globalThis.__sentinelTestClient;}
});
