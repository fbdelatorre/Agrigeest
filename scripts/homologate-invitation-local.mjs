// Creates only a labelled fictitious workspace in the existing LOCAL pilot.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {createTeamInviteHandler} from '../licensing-server-local/supabase/functions/_shared/teamInvites.mjs';
import {createResendInvitationSender} from '../licensing-server-local/supabase/functions/_shared/teamMail.mjs';
const mode=process.argv[2];
assert.ok(['--prepare-and-send-local-invite','--verify-local-invite'].includes(mode),'Modo local explícito obrigatório.');
const root='checks.local/licensing-local',stateFile=root+'/real-invitation-homologation.local.json';
const c=JSON.parse(await readFile(root+'/operational-bridge-2026-11-24/pilot-context.local.json','utf8'));
assert.equal(c.container,'supabase_db_agrigest-compat15-local');assert.match(c.database,/^agrigest_licensing_pilot_[a-f0-9]{12}$/);
const cfg=JSON.parse(await readFile(join(c.folder,'api.private.json'),'utf8'));assert.equal(cfg.database,c.database);assert.equal(cfg.apiUrl,'http://127.0.0.1:48721');
const env={};for(const line of (await readFile(root+'/resend-validation.env.local','utf8')).split(/\r?\n/)){const at=line.indexOf('=');if(at>0&&!line.trimStart().startsWith('#'))env[line.slice(0,at).trim()]=line.slice(at+1).trim();}
const previous=JSON.parse(await readFile(root+'/resend-validation-state.local.json','utf8'));
assert.ok(previous.accepted&&previous.recipientFingerprint===createHash('sha256').update(env.TEST_RECIPIENT??'').digest('hex'),'Use somente o destinatário do teste já confirmado.');
const send=createResendInvitationSender({apiKey:env.RESEND_API_KEY,from:'acesso@xn--dzsoluoesagricolas-dvb.com.br'});
const sql=input=>{const r=spawnSync(join(process.env.LOCALAPPDATA,'Programs/DockerDesktop/resources/bin/docker.exe'),['exec','-i','-e','PGPASSWORD',c.container,'psql','-X','-w','-qAt','-U','supabase_admin','-d',c.database,'-v','ON_ERROR_STOP=1'],{env:{...process.env,PGPASSWORD:'postgres'},input,encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error('Verificação local falhou. Nenhuma ação remota de banco foi executada.');return r.stdout.trim();};
const literal=v=>"'"+String(v).replaceAll("'","''")+"'";
const profile=()=>sql(`SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id),'[]') FROM public.user_profiles p JOIN auth.users u ON u.id=p.id WHERE lower(u.email)=lower(${literal(env.TEST_RECIPIENT)});`);
let state;try{state=JSON.parse(await readFile(stateFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
const client=key=>createClient(cfg.apiUrl,key,{auth:{persistSession:false,autoRefreshToken:false}}),ok=r=>{if(r.error)throw Error('O serviço local não concluiu a ação.');return r.data;};
if(!state){
 assert.equal(mode,'--prepare-and-send-local-invite');
 const result=JSON.parse(await readFile(root+'/operational-team-2026-11-24/e2e-result.json','utf8'));assert.ok(result.passed&&result.originalPublicDataUnchanged&&result.fixtureRemoved,'Teste completo local obrigatório.');
 state={database:c.database,institution:randomUUID(),organization:randomUUID(),license:randomUUID(),request:randomUUID(),secret:randomBytes(32).toString('hex'),password:'A1'+randomBytes(24).toString('hex'),ownerEmail:'owner-invite-homologation-'+randomUUID()+'@example.test',profileBefore:profile(),recipientFingerprint:previous.recipientFingerprint,createdAt:new Date().toISOString(),sent:false};
 await writeFile(stateFile,JSON.stringify(state),{flag:'wx'});
}
assert.equal(state.database,c.database);assert.equal(state.recipientFingerprint,previous.recipientFingerprint);
const owner=client(cfg.anonKey),admin=client(cfg.serviceKey);
if(mode==='--prepare-and-send-local-invite'){
 if(state.sent){console.log('O convite já foi encaminhado. Abra o email neste computador; nenhum novo envio foi feito.');process.exit(0);}
 if(!state.owner){state.owner=ok(await admin.auth.admin.createUser({email:state.ownerEmail,password:state.password,email_confirm:true})).user.id;await writeFile(stateFile,JSON.stringify(state));}
 if(!state.seeded){
  sql(`BEGIN;INSERT INTO public.institutions(id,name,created_by) VALUES(${literal(state.institution)},'HOMOLOGAÇÃO EMAIL — FAZENDA FICTÍCIA',${literal(state.owner)}) ON CONFLICT(id) DO NOTHING;
  INSERT INTO licensing.licenses(id,owner_id,label,kind,period,status,extras,amount_minor,complimentary,test_mode) VALUES(${literal(state.license)},${literal(state.owner)},'HOMOLOGAÇÃO EMAIL — SEM COBRANÇA','farm','monthly','active',0,0,true,true) ON CONFLICT(id) DO NOTHING;
  INSERT INTO licensing_private.organizations(id,license_id,name,kind,owner_id,operational_institution_id) VALUES(${literal(state.organization)},${literal(state.license)},'HOMOLOGAÇÃO EMAIL — FAZENDA FICTÍCIA','farm',${literal(state.owner)},${literal(state.institution)}) ON CONFLICT(id) DO NOTHING;
  INSERT INTO licensing_private.operational_enrollments(institution_id,organization_id,enforce) VALUES(${literal(state.institution)},${literal(state.organization)},true) ON CONFLICT(institution_id) DO NOTHING;COMMIT;`);
  state.seeded=true;await writeFile(stateFile,JSON.stringify(state));
 }
 const session=ok(await owner.auth.signInWithPassword({email:state.ownerEmail,password:state.password})).session;
 const handler=createTeamInviteHandler({localOnly:true,portalUrl:'http://127.0.0.1:48780/convite',secret:state.secret,
  authenticate:async()=>ok(await owner.auth.getUser()).user.id,
  create:async(_request,args)=>ok(await owner.schema('licensing').rpc('workspace_invite',args)),
  markDelivery:async(id,sent)=>ok(await admin.schema('licensing').rpc('workspace_mark_delivery',{p_invite:id,p_sent:sent})),
  send:async message=>{await send({...message,subject:'Convite de homologação — DZ Soluções Agrícolas',text:message.text+'\n\nAbra o link neste computador, com o piloto local disponível. Esta fazenda é fictícia.'});},
 });
 const response=await handler(new Request(cfg.apiUrl+'/functions/v1/team-invite',{method:'POST',headers:{Authorization:'Bearer '+session.access_token},body:JSON.stringify({organization_id:state.organization,email:env.TEST_RECIPIENT,role:'field_monitor',farms:[],consultancy_id:null,request_id:state.request})}));
 const result=await response.json();
 if(result.state!=='sent')throw Error('Envio do convite não confirmado; a tentativa local foi preservada.');
 state.sent=true;state.invitation=result.invitation_id;await writeFile(stateFile,JSON.stringify(state));
 console.log('PASS: convite real encaminhado pelo Resend para o destinatário confirmado. Fazenda fictícia no piloto local; produção não acessada. Abra o email neste computador e aceite o convite.');
}else{
 assert.ok(state.sent&&state.invitation);
 const result=JSON.parse(sql(`SELECT json_build_object('accepted',i.state='accepted','role',m.role,'farm',m.organization_id=${literal(state.organization)}::uuid,'sameRecipient',lower(u.email)=lower(${literal(env.TEST_RECIPIENT)})) FROM licensing_private.team_invitations i LEFT JOIN licensing_private.memberships m ON m.organization_id=i.organization_id AND m.user_id=i.accepted_by AND m.revoked_at IS NULL LEFT JOIN auth.users u ON u.id=i.accepted_by WHERE i.id=${literal(state.invitation)};`));
 const unchanged=state.profileBefore==='[]'||profile()===state.profileBefore;
 const passed=result.accepted&&result.role==='field_monitor'&&result.farm&&result.sameRecipient&&unchanged;
 await writeFile(root+'/real-invitation-homologation-result.json',JSON.stringify({passed,accepted:result.accepted,correctRole:result.role==='field_monitor',correctFarm:result.farm,correctRecipient:result.sameRecipient,existingProfileUnchanged:unchanged,productionTouched:false}));
 console.log(passed?'PASS: convite aceito pelo destinatário correto, como monitor na fazenda fictícia. Perfil anterior preservado.':'PENDENTE: a aceitação do convite ainda precisa ser concluída ou revisada.');
}
