const paid=new Set(['CONFIRMED','RECEIVED','DUNNING_RECEIVED','RECEIVED_IN_CASH']);
export async function stopUnpaidRenewals(provider,job){
 if(!provider.listRenewalPayments||!provider.getPayment||!provider.cancelUnpaidRenewal||!provider.restorePayment)throw Error('RENEWAL_CANCELLATION_NOT_CONFIGURED');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),cutoff=job.renewal_cutoff??today;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(cutoff))throw Error('INVALID_RENEWAL_CUTOFF');
 const candidates=[];let complete=false;
 for(let offset=0;offset<=400;offset+=100){const list=await provider.listRenewalPayments(job.subscription_id,cutoff,offset);if(!Array.isArray(list?.data)||list.data.length>100)throw Error('INVALID_RENEWAL_LIST');candidates.push(...list.data);if(!list.hasMore){complete=true;break;}}
 if(!complete)throw Error('RENEWAL_SCAN_REQUIRES_REVIEW');
 for(const item of candidates){
  if(typeof item?.id!=='string'||!/^[a-zA-Z0-9_-]{1,200}$/.test(item.id)||item.subscription!==job.subscription_id||item.customer!==job.customer_id||!/^\d{4}-\d{2}-\d{2}$/.test(item.dueDate??'')||item.dueDate<cutoff)throw Error('RENEWAL_CONTRACT_MISMATCH');
  if(item.deleted||!['PENDING','OVERDUE'].includes(item.status))continue;
  const fresh=await provider.getPayment(item.id);
  if(fresh?.id!==item.id||fresh.subscription!==job.subscription_id||fresh.customer!==job.customer_id||fresh.dueDate!==item.dueDate)throw Error('RENEWAL_CONTRACT_MISMATCH');
  if(fresh.deleted||!['PENDING','OVERDUE'].includes(fresh.status)||fresh.paymentDate||fresh.clientPaymentDate||fresh.confirmedDate)continue;
  await provider.cancelUnpaidRenewal(item.id);let after=await provider.getPayment(item.id);
  // A simultaneous receipt must retain its paid record. Deletion never refunds it.
  if(paid.has(after?.status)&&after.deleted){await provider.restorePayment(item.id);after=await provider.getPayment(item.id);}
  if(after?.id!==item.id||after.subscription!==job.subscription_id||after.customer!==job.customer_id||(!after.deleted&&!paid.has(after.status)))throw Error('RENEWAL_CANCELLATION_REQUIRES_REVIEW');
 }
}
