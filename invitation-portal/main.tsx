import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,Link} from 'react-router-dom';
import {LanguageProvider} from '../src/context/LanguageContext';
import PilotInvite from '../src/pages/PilotInvite';
import PasswordRecovery from '../src/pages/auth/PasswordRecovery';
import '../src/index.css';
const applicationUrl=String(import.meta.env.VITE_PORTAL_APP_URL);
if(!/^https:\/\/[a-f0-9]{24}--agrigeest\.netlify\.app$/.test(applicationUrl))throw Error('INVALID_APPLICATION_PORTAL');
createRoot(document.getElementById('root')!).render(<LanguageProvider><BrowserRouter><Routes><Route path="/recuperar-senha" element={<PasswordRecovery/>}/><Route path="*" element={<><PilotInvite redirectTo={location.origin+'/convite'} applicationUrl={applicationUrl}/><div className="max-w-xl mx-auto p-4"><Link to="/recuperar-senha">Esqueci minha senha</Link><p className="text-sm mt-3">Após aceitar, entre no aplicativo e solicite ao proprietário a autorização deste aparelho. A conta permanece cadastrada mesmo após o encerramento de um vínculo.</p></div></>}/></Routes></BrowserRouter></LanguageProvider>);
