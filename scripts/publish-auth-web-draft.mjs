// Netlify draft only: never updates the published production deployment.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
assert.equal(process.argv[2],'--draft-only');
const pointer='checks.local/licensing-local/latest-auth-web.local.json',state=JSON.parse(await readFile(pointer,'utf8'));
assert.ok(state.prepared&&state.authOnly&&state.noFarmWriteUi&&state.noServiceWorker);
assert.ok(JSON.parse(await readFile(join(state.folder,'browser-result.json'),'utf8')).passed,'Teste de navegador obrigatório.');
assert.equal(state.published,false,'Já publicado: conferir o relatório existente antes de criar outro endereço.');
assert.ok(!state.deployId,'Há uma tentativa já criada: consultar seu estado antes de publicar novamente.');
const token=(await readFile('checks.local/licensing-local/netlify-auth.local.txt','utf8')).trim();assert.ok(token.length>20&&!/\s/.test(token),'Preencher o token Netlify no arquivo privado.');
const files={};for(const file of state.files){const body=await readFile(join(state.dist,file.name));assert.equal(createHash('sha256').update(body).digest('hex'),file.sha256);files['/'+file.name]=file.sha1;}
const api='https://api.netlify.com/api/v1';
async function request(path,options={}){
 const response=await fetch(api+path,{...options,headers:{Authorization:'Bearer '+token,...options.headers},redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!response.ok){await response.body?.cancel();throw Error('Netlify não concluiu a etapa (HTTP '+response.status+'). Nenhum segredo foi exibido.');}
 return response.status===204?null:response.json();
}
try{
 const before=await request('/sites/agrigeest.netlify.app');assert.equal(before.name,'agrigeest');assert.ok(before.published_deploy?.id);
 state.productionDeployBefore=before.published_deploy.id;state.siteId=before.id;
 const deploy=await request('/sites/'+encodeURIComponent(before.id)+'/deploys?draft=true',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({draft:true,files})});
 assert.equal(deploy.site_id,before.id);assert.match(deploy.id,/^[a-f0-9]{24}$/);state.deployId=deploy.id;await writeFile(pointer,JSON.stringify(state,null,2));
 for(const digest of deploy.required??[]){const file=state.files.find(f=>f.sha1===digest);assert.ok(file,'Servidor solicitou arquivo fora do pacote.');await request('/deploys/'+deploy.id+'/files/'+file.name.split('/').map(encodeURIComponent).join('/'),{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:await readFile(join(state.dist,file.name))});}
 assert.equal((deploy.required_functions??[]).length,0);
 let ready;
 for(let attempt=0;attempt<30;attempt++){
  const value=await request('/deploys/'+deploy.id);if(value.state==='ready'){ready=value;break;}if(value.state==='error')throw Error('Netlify recusou o draft.');await new Promise(resolve=>setTimeout(resolve,500));
 }
 assert.ok(ready,'Draft ainda em processamento: consultar antes de criar outra tentativa.');
 const url=new URL(ready.deploy_ssl_url??ready.deploy_url);assert.equal(url.protocol,'https:');assert.ok(url.hostname.endsWith('--agrigeest.netlify.app'));
 const after=await request('/sites/'+before.id);assert.equal(after.published_deploy?.id,before.published_deploy.id,'Publicação principal mudou: revisar antes de prosseguir.');
 state.published=true;state.url=url.origin;state.productionUnchanged=true;state.authRedirectsConfigured=false;state.redirectsRequired=[state.url+'/login',state.url+'/recuperar-senha',...(state.invitationTestOrganizationId?[state.url+'/convite']:[])];delete state.failure;
 console.log('PASS: draft de autenticação publicado em '+state.url+'. Publicação principal preservada. Falta autorizar os dois retornos no Supabase antes dos testes reais de email.');
}catch(e){state.failure=e.message;console.error('FAIL: '+e.message);process.exitCode=1;}
finally{await writeFile(pointer,JSON.stringify(state,null,2));await writeFile(join(state.folder,'deploy-result.json'),JSON.stringify(state,null,2));}
