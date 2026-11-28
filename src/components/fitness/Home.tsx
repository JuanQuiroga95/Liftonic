import { redirect } from 'next/navigation';
import { getSession } from '@/lib/fitness/auth';
import { cuentaFitActiva } from '@/lib/fitness/db';
import LogoutButton from '@/components/ui/LogoutButton';
import Workspace from './Workspace';
import FitTheme from './FitTheme';
import './base.css';
import './estilo.css';
import './liftonic.css';
export default async function Home({ role }: {role:'profe_fit'|'cliente_fit'}) {
  const s=await getSession();
  if(!s)redirect('/login');
  if(s.rol!==role)redirect('/dashboard');
  const active=await cuentaFitActiva(s);
  return <div data-producto="fitness" className="fit-root"><FitTheme/><main className={role==='profe_fit'?'fit-shell fit-shell-ancho':'fit-shell'}><header className="fit-header"><a className="fit-brand" href={role==='profe_fit'?'/dashboard/profesor/fitness':'/dashboard/alumno/fitness'}>Liftonic</a><LogoutButton/></header><div className="fit-welcome"><h1>Hola, {s.nombre}</h1><a href={role==='profe_fit'?'/dashboard/profesor':'/dashboard/alumno'}>Rutinas y registros anteriores</a></div>{active?<Workspace rol={role} userId={s.userId}/>:<p role="alert">Tu cuenta no está disponible. Contactá a tu profesor.</p>}</main></div>;
}
