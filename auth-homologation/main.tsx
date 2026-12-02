import {useEffect,useState,useSyncExternalStore,type FormEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,Link,useNavigate} from 'react-router-dom';
import type {Session} from '@supabase/supabase-js';
import {supabase} from '../src/lib/supabase';
import {recoverySnapshot,subscribeRecovery} from '../src/lib/passwordRecovery';
import {validRegistrationPassword,registrationPasswordHint} from '../src/features/licensing/accountAccess';
import PasswordRecovery from '../src/pages/auth/PasswordRecovery';
import '../src/index.css';
import './style.css';
import HostedInviteTest from './HostedInviteTest';

function Account({register=false}:{register?:boolean}){
 const navigate=useNavigate(),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[name,setName]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const submit=async(event:FormEvent)=>{
  event.preventDefault();if(busy)return;setNotice('');
  if(!navigator.onLine){setNotice('Conecte-se à internet para continuar.');return;}
  if(register&&!validRegistrationPassword(password)){setNotice(registrationPasswordHint);return;}
  setBusy(true);
  try{
   if(register){
    const words=name.trim().split(/\s+/);
    const {error}=await supabase.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:location.origin+'/login',data:{full_name:name.trim(),first_name:words[0]??'',last_name:words.slice(1).join(' ')}}});
    if(error)throw error;
    setPassword('');setNotice('Cadastro solicitado. Confira o email de confirmação, inclusive no spam. Depois volte para entrar.');
   }else{
    const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});if(error)throw error;
    setPassword('');navigate('/',{replace:true});
   }
  }catch{setNotice(register?'Não foi possível concluir o cadastro. Confira os dados e tente novamente em alguns minutos.':'Não foi possível entrar. Confira email, senha e conexão.');}
  finally{setBusy(false);}
 };
 return <section className="auth-card"><h1>{register?'Cadastro de usuário':'Entrar na conta'}</h1>
  {register&&<p>A conta será criada sem fazenda e sem função.</p>}
  <form onSubmit={submit}>
   {register&&<label>Nome<input required autoComplete="name" value={name} disabled={busy} onChange={e=>setName(e.target.value)} maxLength={150}/></label>}
   <label>Email<input type="email" required autoComplete="email" value={email} disabled={busy} onChange={e=>setEmail(e.target.value)} maxLength={254}/></label>
   <label>Senha<input type="password" required autoComplete={register?'new-password':'current-password'} value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/></label>
   {register&&<p>{registrationPasswordHint}</p>}
   {notice&&<p role="status">{notice}</p>}
   <button disabled={busy}>{busy?'Aguarde…':register?'Criar conta':'Entrar'}</button>
  </form>
  <Link to="/recuperar-senha">Esqueci minha senha</Link>
  <Link to={register?'/login':'/cadastro'}>{register?'Já tenho conta':'Criar conta sem fazenda'}</Link>
 </section>;
}
function Connection({session}:{session:Session|null}){
 const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 if(!session)return <Account/>;
 const check=async()=>{
  setBusy(true);setNotice('');
  try{
   const {data:profile,error}=await supabase.from('user_profiles').select('id,institution_id').eq('id',session.user.id).single();if(error)throw error;
   if(!profile?.institution_id){setNotice('Conta confirmada e sem fazenda. Aguarde um convite para receber acesso.');return;}
   const [areas,products]=await Promise.all([supabase.from('areas').select('id',{count:'exact',head:true}),supabase.from('products').select('id',{count:'exact',head:true})]);
   if(areas.error||products.error)throw Error('READ_FAILED');
   setNotice('Conexão confirmada. Leitura autorizada: '+areas.count+' áreas e '+products.count+' produtos. Nenhum lançamento foi modificado.');
  }catch{setNotice('Não foi possível concluir a leitura. Confira sua conexão e tente novamente.');}
  finally{setBusy(false);}
 };
 return <section className="auth-card"><h1>Conta conectada</h1><p>{session.user.email}</p><p>O login foi validado pelo Supabase real.</p>
  <button disabled={busy} onClick={()=>void check()}>{busy?'Conferindo…':'Verificar leitura da fazenda'}</button>
  {notice&&<p role="status">{notice}</p>}
  {import.meta.env.VITE_INVITE_HOMOLOGATION_ORG_ID&&<Link to="/convite">Testar convite hospedado</Link>}
  <button onClick={()=>void supabase.auth.signOut({scope:'local'})}>Sair desta página de teste</button>
 </section>;
}
function Preview(){
 const recovery=useSyncExternalStore(subscribeRecovery,recoverySnapshot),[session,setSession]=useState<Session|null>(null),[loading,setLoading]=useState(true);
 useEffect(()=>{let live=true;const timer=setTimeout(()=>{if(live)setLoading(false);},5000);
  void supabase.auth.getSession().then(({data})=>{if(live){setSession(data.session);setLoading(false);}}).catch(()=>{if(live)setLoading(false);});
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,value)=>{if(live){setSession(value);setLoading(false);}});
  return()=>{live=false;clearTimeout(timer);subscription.unsubscribe();};
 },[]);
 return <><aside className="auth-banner"><strong>HOMOLOGAÇÃO DE ACESSO • CONTA REAL</strong><p>Cadastro e troca de senha nesta página afetam sua conta real. Esta versão não oferece lançamentos agrícolas.</p></aside>
  {recovery?<PasswordRecovery/>:loading?<p role="status">Verificando sua sessão…</p>:<Routes>
   <Route path="/login" element={session?<Connection session={session}/>:<Account/>}/>
   <Route path="/cadastro" element={session?<Connection session={session}/>:<Account register/>}/>
   <Route path="/recuperar-senha" element={<PasswordRecovery/>}/>
   <Route path="/convite" element={<HostedInviteTest session={session}/>}/>
   <Route path="*" element={<Connection session={session}/>}/>
  </Routes>}
 </>;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><Preview/></BrowserRouter>);
