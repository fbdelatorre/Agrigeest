import {useState, useSyncExternalStore} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {supabase} from '../../lib/supabase';
import {recoverySnapshot, subscribeRecovery, setPasswordRecovery} from '../../lib/passwordRecovery';
import {validRegistrationPassword, registrationPasswordHint} from '../../features/licensing/accountAccess';

export default function PasswordRecovery() {
 const recovery = useSyncExternalStore(subscribeRecovery, recoverySnapshot);
 const navigate = useNavigate();
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirmation,setConfirmation]=useState('');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 const submit=async(event:React.FormEvent)=>{
  event.preventDefault();setError('');setMessage('');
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
    const base=import.meta.env.MODE==='native'?'https://agrigeest.netlify.app':window.location.origin;
    const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:base+'/recuperar-senha'});if(error)throw error;
    setMessage('Se este email tiver uma conta, você receberá um link para criar uma nova senha. Confira também a pasta de spam.');
   }
  }catch{
   setError(recovery?'Não foi possível atualizar a senha. Confira sua conexão; se o link expirou, solicite outro.':'Não foi possível solicitar o email. Confira sua conexão e tente novamente em alguns minutos.');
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
    <button className="bg-green-800 text-white rounded px-4 py-3 w-full disabled:opacity-50" disabled={busy}>{busy?'Aguarde…':recovery?'Salvar nova senha':'Enviar link de recuperação'}</button>
   </form>}
   {recovery?<button className="underline" onClick={leave} disabled={busy}>{saved?'Continuar':'Voltar ao login'}</button>:<Link className="block underline" to="/login">Voltar ao login</Link>}
  </section>
 </main>;
}
