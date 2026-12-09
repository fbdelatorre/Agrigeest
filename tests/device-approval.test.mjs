import test from 'node:test';import assert from 'node:assert/strict';import {readFile,readdir} from 'node:fs/promises';import {randomUUID,randomBytes} from 'node:crypto';import {PGlite} from '@electric-sql/pglite';
test('only owner approves a named user device; requests cannot bypass quota, revocation or rehire',async()=>{
 const db=new PGlite(),owner={id:randomUUID(),session:randomUUID()},staff={id:randomUUID(),session:randomUUID()},outsider={id:randomUUID(),session:randomUUID()};
 const call=(u,fn,args)=>db.transaction(async tx=>{await tx.exec('SET LOCAL ROLE authenticated');await tx.query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[u.id,JSON.stringify({session_id:u.session})]);return(await tx.query(`SELECT licensing.${fn}(${args.map((_,i)=>'$'+(i+1)).join(',')})r`,args)).rows[0].r;});
 const next=async u=>{const value={...u,session:randomUUID()};await db.query('INSERT INTO auth.sessions(id,user_id) VALUES($1,$2)',[value.session,value.id]);return value;};
 try{
 await db.exec("CREATE SCHEMA auth;CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN BYPASSRLS;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,banned_until timestamptz,raw_user_meta_data jsonb);CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz);CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claims',true),'')::jsonb $$;GRANT USAGE ON SCHEMA auth TO authenticated;");
 for(const u of [owner,staff,outsider]){await db.query("INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES($1,$2,now(),$3)",[u.id,u.id+'@example.test',{full_name:u===staff?'Funcionário Fictício':'Conta Teste'}]);await db.query('INSERT INTO auth.sessions(id,user_id) VALUES($1,$2)',[u.session,u.id]);}
 for(const name of(await readdir('licensing-server-local/supabase/migrations')).filter(n=>n.endsWith('.sql')).sort())await db.exec(await readFile('licensing-server-local/supabase/migrations/'+name,'utf8'));
 const license=(await db.query("INSERT INTO licensing.licenses(owner_id,label,kind,period,status,complimentary,test_mode) VALUES($1,'Fixture aprovação','farm','monthly','active',true,true) RETURNING id",[owner.id])).rows[0].id;
 const org=await call(owner,'workspace_initialize',[license,randomUUID()]);
 const hire=async()=>{const i=await call(owner,'workspace_invite',[org,staff.id+'@example.test','field_monitor',[],null,randomBytes(32).toString('hex'),randomUUID()]);return call(staff,'workspace_accept',[i.id,randomUUID()]);};let membership=await hire();
 const proof={installation:randomUUID(),secret:randomBytes(32).toString('hex')},args=[license,proof.installation,proof.secret,'Celular do funcionário'];
 await assert.rejects(call(staff,'register_device',args),/OWNER_REQUIRED/);
 let request=await call(staff,'request_device',args);assert.equal(request.state,'pending');assert.deepEqual(await call(staff,'request_device',args),request);assert.equal((await call(owner,'owner_devices',[license])).used,0);assert.equal(await call(staff,'device_access',[license,proof.installation,proof.secret]),false);
 const memberCount=async()=>{const t=await call(owner,'workspace_team',[org]);return t.members.find(m=>m.id===membership).authorized_devices;};assert.equal(await memberCount(),0);assert.equal((await call(owner,'workspace_team',[org])).owner_authorized_devices,0);
 await assert.rejects(call(staff,'review_device_request',[request.request_id,request.version,true]),/OWNER_REQUIRED/);await assert.rejects(call(outsider,'review_device_request',[request.request_id,request.version,true]),/OWNER_REQUIRED/);
 let summary=await call(owner,'owner_devices',[license]);assert.equal(summary.requests[0].user_name,'Funcionário Fictício');assert.equal(summary.requests[0].user_email,staff.id+'@example.test');assert.ok(!JSON.stringify(summary).includes(proof.secret));assert.ok(!JSON.stringify(summary).includes(staff.session));
 await assert.rejects(call(owner,'review_device_request',[request.request_id,randomUUID(),true]),/DEVICE_REQUEST_CHANGED/);
 const id=await call(owner,'review_device_request',[request.request_id,request.version,true]);assert.equal(await call(owner,'review_device_request',[request.request_id,request.version,true]),id);assert.equal((await call(owner,'owner_devices',[license])).used,1);assert.equal(await call(staff,'device_access',[license,proof.installation,proof.secret]),true);
 assert.equal(await memberCount(),1);
 await assert.rejects(call(staff,'revoke_my_device',[license,id]),/OWNER_REQUIRED/);
 const fresh=await next(staff),resumeArgs=[license,proof.installation,proof.secret];
 const requestCount=async()=>(await db.query('SELECT count(*)::int n FROM licensing_private.device_requests')).rows[0].n;
 const previousRequests=await requestCount();
 assert.equal(await call(fresh,'resume_device',[license,randomUUID(),proof.secret]),false,'Unknown installation must not be registered');
 assert.equal(await call(fresh,'resume_device',[license,proof.installation,'b'.repeat(64)]),false,'Wrong proof must not rebind a device');
 await assert.rejects(call(outsider,'resume_device',resumeArgs),/LICENSE_MEMBERSHIP_REQUIRED/);
 assert.equal(await call(fresh,'resume_device',resumeArgs),true);
 assert.equal(await call(fresh,'resume_device',resumeArgs),true,'Resuming the same session is idempotent');
 assert.equal(await requestCount(),previousRequests,'Automatic recovery must not create approval requests');
 assert.equal((await call(owner,'owner_devices',[license])).used,1,'Resuming must not occupy another slot');
 assert.equal(await call(fresh,'device_access',resumeArgs),true);assert.equal(await call(staff,'device_access',resumeArgs),false);staff.session=fresh.session;
 await call(owner,'revoke_device',[license,id]);await call(owner,'review_device_request',[request.request_id,request.version,true]);assert.equal(await call(staff,'device_access',[license,proof.installation,proof.secret]),false,'Replaying approval cannot undo a later revocation');
 assert.equal(await memberCount(),0);
 assert.equal(await call(staff,'resume_device',resumeArgs),false,'Owner revocation must survive automatic recovery');
 request=await call(staff,'request_device',args);await call(owner,'review_device_request',[request.request_id,request.version,false]);assert.equal((await call(owner,'owner_devices',[license])).used,0);assert.equal(await call(staff,'device_access',[license,proof.installation,proof.secret]),false);
 request=await call(staff,'request_device',args);await call(owner,'workspace_remove_member',[org,membership,false,randomUUID()]);
 await assert.rejects(call(staff,'resume_device',resumeArgs),/LICENSE_MEMBERSHIP_REQUIRED/);
 membership=await hire();assert.equal(await call(staff,'resume_device',resumeArgs),false,'Rehiring does not restore an approval for the former membership');
 await assert.rejects(call(owner,'review_device_request',[request.request_id,request.version,true]),/LICENSE_MEMBERSHIP_REQUIRED/);
 const renewed=await call(staff,'request_device',args);assert.notEqual(renewed.version,request.version);await assert.rejects(call(owner,'review_device_request',[request.request_id,request.version,true]),/DEVICE_REQUEST_CHANGED/);await call(owner,'review_device_request',[renewed.request_id,renewed.version,true]);
 for(let i=0;i<5;i++){const u=await next(owner);await call(u,'register_device',[license,randomUUID(),randomBytes(32).toString('hex'),'Computador do proprietário']);}
 assert.equal(await memberCount(),1);assert.equal((await call(owner,'workspace_team',[org])).owner_authorized_devices,5);
 const secondLicense=(await db.query("INSERT INTO licensing.licenses(owner_id,label,kind,period,status,complimentary,test_mode) VALUES($1,'Outra licença','farm','monthly','active',true,true) RETURNING id",[owner.id])).rows[0].id;
 await call(owner,'workspace_initialize',[secondLicense,randomUUID()]);await call(owner,'register_device',[secondLicense,randomUUID(),randomBytes(32).toString('hex'),'Outro aparelho de outra licença']);assert.equal((await call(owner,'workspace_team',[org])).owner_authorized_devices,5,'Other licenses must not inflate this farm count');
 const otherSession=await next(staff),secondArgs=[license,randomUUID(),randomBytes(32).toString('hex'),'Segundo aparelho'];const waiting=await call(otherSession,'request_device',secondArgs);assert.equal(waiting.state,'pending');assert.equal((await call(owner,'owner_devices',[license])).used,6);await assert.rejects(call(owner,'review_device_request',[waiting.request_id,waiting.version,true]),/DEVICE_LIMIT_REACHED/);
 await db.query("UPDATE auth.sessions SET not_after=now()-interval '1 minute' WHERE id=$1",[otherSession.session]);await assert.rejects(call(owner,'review_device_request',[waiting.request_id,waiting.version,true]),/DEVICE_REQUEST_SESSION_EXPIRED/);
 await call(owner,'review_device_request',[waiting.request_id,waiting.version,false]);
 }finally{await db.close();}
});
