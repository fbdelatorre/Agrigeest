export type RemovalNotice={message:string;warning?:boolean};
export function memberRemovalNotice(value:unknown,cancelExtra:boolean):RemovalNotice{
 if(!value||typeof value!=='object'||!('removed' in value)||value.removed!==true)throw Error('MEMBER_REMOVAL_UNCONFIRMED');
 const result=value as {billing_requested?:boolean;billing_error?:boolean};
 const saved='Funcionário desligado e autorizações desta licença revogadas. A conta, a autoria e os lançamentos foram preservados.';
 if(!cancelExtra)return {message:saved+' A cota contratada foi mantida e a vaga fica disponível para outro convite.'};
 if(result.billing_error||result.billing_requested!==true)return {warning:true,message:saved+' A cota adicional NÃO foi cancelada. Confira as vagas e a situação da cobrança em Plano e licenças; não considere o pagamento reduzido.'};
 return {message:saved+' O cancelamento de uma cota adicional foi solicitado. A redução depende da confirmação do Asaas; acompanhe em Plano e licenças. Faturas já emitidas permanecem registradas.'};
}
