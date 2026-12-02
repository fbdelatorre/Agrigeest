// Server-only transport. Neither credentials nor provider errors reach clients.
export const invitationPortal = 'https://agrigeest.netlify.app/convite';
const senderDomain = 'xn--dzsoluoesagricolas-dvb.com.br';
export function createResendInvitationSender({apiKey, from, fetchImpl = fetch}) {
 if(typeof apiKey !== 'string' || !/^re_[A-Za-z0-9_-]+$/.test(apiKey) ||
    typeof from !== 'string' || !new RegExp('^[A-Za-z0-9._+-]+@'+senderDomain.replaceAll('.', '\\.')+'$').test(from))
  throw Error('TEAM_MAIL_NOT_CONFIGURED');
 return async ({email, subject, text, invitationId}) => {
  if(typeof email !== 'string' || !/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(email) ||
     !/^[a-f0-9-]{36}$/i.test(invitationId ?? '')) throw Error('INVALID_INVITATION_MAIL');
  try {
   const response = await fetchImpl('https://api.resend.com/emails', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':'team-invite/'+invitationId},
    body:JSON.stringify({from:'DZ Soluções Agrícolas <'+from+'>',to:[email],subject,text}),
   });
   if(!response.ok) { await response.body?.cancel(); throw Error('TEAM_MAIL_UNAVAILABLE'); }
   const result = await response.json();
   if(typeof result?.id !== 'string' || !result.id) throw Error('TEAM_MAIL_UNAVAILABLE');
  } catch { throw Error('TEAM_MAIL_UNAVAILABLE'); }
 };
}
