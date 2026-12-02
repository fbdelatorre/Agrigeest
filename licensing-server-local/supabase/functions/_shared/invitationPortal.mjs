export const invitationPortal='https://agrigeest.netlify.app/convite';
export function isTrustedInvitationPortal(value){
 if(value===invitationPortal)return true;
 try{const url=new URL(value);return url.protocol==='https:'&&/^[a-f0-9]{24}--agrigeest\.netlify\.app$/.test(url.hostname)&&url.pathname==='/convite'&&!url.port&&!url.search&&!url.hash&&!url.username&&!url.password;}catch{return false;}
}
