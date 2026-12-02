export function passwordRecoveryFeedback(error,changingPassword=false){
 const code=typeof error?.code==='string'?error.code:'';
 if(!changingPassword&&(error?.status===429||['over_email_send_rate_limit','over_request_rate_limit'].includes(code))){
  const seconds=String(error?.message??'').match(/after\s+(\d+)\s+seconds?/i)?.[1];
  const waitSeconds=seconds?Math.min(3600,Math.max(1,Number(seconds))):60;
  return {message:`Aguarde ${waitSeconds} segundos para solicitar outro email. Confira também a caixa de entrada e o spam: o pedido anterior pode já ter sido enviado.`,waitSeconds};
 }
 if(changingPassword&&code==='same_password')return {message:'Escolha uma senha diferente da senha atual.',waitSeconds:0};
 if(changingPassword)return {message:'Não foi possível atualizar a senha. Confira sua conexão; se o link expirou, solicite outro.',waitSeconds:0};
 if(Number(error?.status)>=500)return {message:'O serviço de email não conseguiu concluir o envio. Tente novamente em alguns minutos.',waitSeconds:0};
 return {message:'Não foi possível solicitar o email. Confira sua conexão e tente novamente em alguns minutos.',waitSeconds:0};
}
