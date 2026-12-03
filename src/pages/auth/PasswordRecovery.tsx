import {useEffect,useState, useSyncExternalStore} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {supabase} from '../../lib/supabase';
import {recoverySnapshot, subscribeRecovery, setPasswordRecovery} from '../../lib/passwordRecovery';
import {validRegistrationPassword, registrationPasswordHint} from '../../features/licensing/accountAccess';
import {passwordRecoveryFeedback} from '../../lib/passwordRecoveryFeedback.mjs';
import {licensingRuntime} from '../../features/licensing/clientRuntime';

const cooldownKey='agrigest:password-recovery-next';
function savedCooldown(){try{const value=Number(sessionStorage.getItem(cooldownKey));return Number.isFinite(value)&&value>Date.now()&&value<=Date.now()+3600000?value:0;}catch{return 0;}}

export default function PasswordRecovery() {
 const recovery = useSyncExternalStore(subscribeRecovery, recoverySnapshot);
 const navigate = useNavigate();
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirmation,setConfirmation]=useState('');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 const [nextAllowed,setNextAllowed]=useState(savedCooldown),[now,setNow]=useState(Date.now);
 const remaining=Math.max(0,Math.ceil((nextAllowed-now)/1000));
 useEffect(()=>{if(!nextAllowed)return;const timer=setInterval(()=>{const value=Date.now();setNow(value);if(value>=nextAllowed){setNextAllowed(0);try{sessionStorage.removeItem(cooldownKey);}catch{}}},1000);return()=>clearInterval(timer);},[nextAllowed]);
 const wait=(seconds:number)=>{const value=Date.now();setNow(value);setNextAllowed(value+seconds*1000);try{sessionStorage.setItem(cooldownKey,String(value+seconds*1000));}catch{}};
 const submit=async(event:React.FormEvent)=>{
  event.preventDefault();if(busy||(!recovery&&remaining>0))return;setError('');setMessage('');
  if(!navigator.onLine){setError('Conecte-se à internet para recuperar sua senha.');return;}
  if(recovery&&(!validRegistrationPassword(password)||password!==confirmation)){
   setError(password!==confirmation?'As senhas não coincidem.':registrationPasswordHint);return;
  }
  setBusy(true);
  try{
   if(recovery){
    const {error}=await supabase.auth.updateUser({password});if(error)throw error;
    setPassword('');setConfirmation('');setSaved(true);setMessage('Senha atualizada com sucesso.');
   }else{
    // Native apps send the email link to the web app, where URL tokens can be handled.
    const base=import.meta.env.MODE==='native'?licensingRuntime.accountPortal:window.location.origin;
    const {error}=await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(),{redirectTo:base+'/recuperar-senha'});if(error)throw error;
    wait(60);
    setMessage('Se este email tiver uma conta, você receberá um link para criar uma nova senha. Confira também a pasta de spam.');
   }
  }catch(cause){
   const feedback=passwordRecoveryFeedback(cause,recovery);setError(feedback.message);if(feedback.waitSeconds)wait(feedback.waitSeconds);
  }finally{setBusy(false);}
 };
 const leave=()=>{setPasswordRecovery(false);navigate('/login',{replace:true});};
 return <main className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
  <section className="w-full max-w-md bg-white rounded-xl shadow p-6 space-y-4">
   <h1 className="text-2xl font-bold">{recovery?'Criar nova senha':'Recuperar senha'}</h1>
   {message&&<p role="status" className="text-green-800">{message}</p>}
   {error&&<p role="alert" className="text-red-700">{error}</p>}
   {!saved&&<form onSubmit={submit} className="space-y-4">
    {recovery?<>
     <p>{registrationPasswordHint}</p>
     <label className="block">Nova senha<input className="block border rounded p-3 w-full" type="password" autoComplete="new-password" minLength={8} required value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/></label>
     <label className="block">Confirmar nova senha<input className="block border rounded p-3 w-full" type="password" autoComplete="new-password" minLength={8} required value={confirmation} disabled={busy} onChange={e=>setConfirmation(e.target.value)}/></label>
    </>:<label className="block">Email da sua conta<input className="block border rounded p-3 w-full" type="email" autoComplete="email" required value={email} disabled={busy} onChange={e=>setEmail(e.target.value)}/></label>}
    {!recovery&&remaining>0&&<p role="status">Novo envio disponível em {remaining} segundos. Confira o email já solicitado.</p>}
    <button className="bg-green-800 text-white rounded px-4 py-3 w-full disabled:opacity-50" disabled={busy||(!recovery&&remaining>0)}>{busy?'Aguarde…':recovery?'Salvar nova senha':remaining>0?`Aguarde ${remaining}s`:'Enviar link de recuperação'}</button>
   </form>}
   {recovery?<button className="underline" onClick={leave} disabled={busy}>{saved?'Continuar':'Voltar ao login'}</button>:<Link className="block underline" to="/login">Voltar ao login</Link>}
  </section>
 </main>;
}
