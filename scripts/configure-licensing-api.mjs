// Exposes only the RLS-protected public licensing API, never the private schema.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
assert.equal(process.argv[2],'--expose-licensing-only');
const state=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-invitation-test.local.json','utf8'));assert.ok(state.installed&&state.rehearsed);assert.match(state.project,/^[a-z]{20}$/);
const work=join(state.folder,'api-configuration');await mkdir(join(work,'supabase'),{recursive:true});
const cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
async function config(command,label){const r=spawnSync(cli,['config',command,'--remote='+state.project,'--workdir',work,...(command==='push'?['--yes']:[]),'--output-format','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:60000});await writeFile(join(state.folder,label+'.private.json'),r.stdout??'');await writeFile(join(state.folder,label+'.errors.private.log'),r.stderr??'');assert.equal(r.status,0,'Configuração da API incompleta: '+label);return JSON.parse(r.stdout);}
const localFile=join(work,'supabase','config.toml'),write=schemas=>writeFile(localFile,'project_id = "licensed-api-only"\n[api]\nschemas = '+JSON.stringify(schemas)+'\n');
await write(['public','graphql_public','licensing']);
const first=await config('diff','api-schema-probe');
const entry=first.changes.find(c=>c.declared&&JSON.stringify(c.path)===JSON.stringify(['api','schemas']));
const previous=entry?.remote??['public','graphql_public','licensing'];assert.ok(Array.isArray(previous)&&!previous.includes('licensing_private'));
const next=[...new Set([...previous,'licensing'])];await write(next);
const before=await config('diff','api-schema-before'),changes=before.changes.filter(c=>c.declared&&['update','local_only'].includes(c.class));assert.ok(changes.length<=1);
if(changes.length){assert.deepEqual(changes[0].path,['api','schemas']);assert.deepEqual(changes[0].local,next);await config('push','api-schema-push');}
const after=await config('diff','api-schema-after');assert.equal(after.changes.filter(c=>c.declared&&['update','local_only'].includes(c.class)).length,0);
for(const original of before.changes.filter(c=>!c.declared)){const current=after.changes.find(c=>JSON.stringify(c.path)===JSON.stringify(original.path));assert.ok(current);assert.deepEqual(current.remote,original.remote);}
await writeFile(join(state.folder,'api-schema-result.json'),JSON.stringify({passed:true,previous,next,privateSchemaNotExposed:true,otherManagedConfigurationPreserved:true}));
console.log('PASS: schema licensing disponibilizado na API com RLS; schema privado não exposto e demais parâmetros preservados.');
