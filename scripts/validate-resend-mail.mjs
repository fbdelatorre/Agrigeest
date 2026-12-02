// Explicitly requested one-message delivery test. No Supabase or farm database access.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {createResendInvitationSender} from '../licensing-server-local/supabase/functions/_shared/teamMail.mjs';
if(process.argv[2]!=='--send-confirmed-test')throw Error('Use --send-confirmed-test only after the user saved their own recipient.');
const root='checks.local/licensing-local',file=root+'/resend-validation.env.local',stateFile=root+'/resend-validation-state.local.json';
const values={};
for(const line of (await readFile(file,'utf8')).split(/\r?\n/)){
 if(!line.trim()||line.trimStart().startsWith('#'))continue;
 const at=line.indexOf('=');if(at<1)throw Error('Arquivo privado inválido.');
 const key=line.slice(0,at).trim();if(!['RESEND_API_KEY','TEST_RECIPIENT'].includes(key))throw Error('Campo não permitido no arquivo privado.');
 values[key]=line.slice(at+1).trim();
}
if(!values.RESEND_API_KEY||!values.TEST_RECIPIENT)throw Error('Preencha a chave de envio e o email próprio no arquivo privado. Não os envie pelo chat.');
const fingerprint=createHash('sha256').update(values.TEST_RECIPIENT).digest('hex');
let state;try{state=JSON.parse(await readFile(stateFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw Error('Estado de envio inválido.');}
if(state){
 if(state.recipientFingerprint!==fingerprint)throw Error('Destinatário mudou: revisar antes de iniciar outro envio.');
 if(state.accepted){console.log('O Resend já aceitou este teste. Confira a caixa de entrada e o spam; nenhum novo email foi enviado.');process.exit(0);}
 if(Date.now()-Date.parse(state.startedAt)>23*3600000)throw Error('Tentativa anterior antiga: revisar entrega antes de repetir fora da janela de idempotência.');
}else{
 state={id:randomUUID(),recipientFingerprint:fingerprint,startedAt:new Date().toISOString(),accepted:false};
 await mkdir(root,{recursive:true});await writeFile(stateFile,JSON.stringify(state),{flag:'wx'});
}
try{
 const send=createResendInvitationSender({apiKey:values.RESEND_API_KEY,from:'acesso@xn--dzsoluoesagricolas-dvb.com.br'});
 await send({invitationId:state.id,email:values.TEST_RECIPIENT,subject:'Teste de envio — DZ Soluções Agrícolas',text:'Este é o teste de envio de emails solicitado por você para o aplicativo.\n\nSe esta mensagem chegou, o transporte pelo Resend está funcionando. A validação dos convites de equipe e dos links de cadastro é uma etapa separada.\n\nDZ Soluções Agrícolas'});
 state.accepted=true;state.acceptedAt=new Date().toISOString();await writeFile(stateFile,JSON.stringify(state));
 console.log('PASS: Resend aceitou o email de teste. Falta confirmar recebimento na caixa de entrada ou spam. Nenhum banco foi consultado ou alterado.');
}catch{
 console.error('O envio não foi confirmado. Confira a chave de envio e o domínio no Resend. A tentativa foi preservada para repetição segura, sem expor credenciais.');process.exitCode=1;
}
