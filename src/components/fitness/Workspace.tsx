'use client';
import { useEffect, useState } from 'react';
import ClientesPanel from './ClientesPanel';
import BibliotecaProfe from './BibliotecaProfe';
import CalendarioFitPanel from './CalendarioFitPanel';
import HoyPanel from './HoyPanel';
import ProgresoPanel from './ProgresoPanel';
import NutricionCliente from './NutricionCliente';
import ChatFit from './ChatFit';
import HabitosPanel from './HabitosPanel';
import CheckinBienestar from './CheckinBienestar';
import CuestionarioCliente from './CuestionarioCliente';
import CuestionariosProfe from './CuestionariosProfe';
import AnamnesisForm from './AnamnesisForm';
import ManualFit from './ManualFit';
import { enviarPendientes } from './entrenoLocal';
import { PushToggle } from './PushNotifications';

export default function Workspace({ rol, userId }: { rol:'profe_fit'|'cliente_fit';userId:number }) {
  const professor=rol==='profe_fit';
  const tabs=professor?['Alumnos','Calendario','Biblioteca','Cuestionarios','Ayuda']:['Hoy','Calendario','Progreso','Nutrición','Chat','Perfil'];
  const [tab,setTab]=useState(tabs[0]);
  const [session,setSession]=useState<number|null>(null);
  const [online,setOnline]=useState(true);
  useEffect(()=>{ const update=()=>{setOnline(navigator.onLine);if(navigator.onLine&&!professor)void enviarPendientes(userId);};update();window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[professor,userId]);
  return <><nav className={`fit-tabs ${professor?'fit-top-nav':'fit-bottom-nav'}`} aria-label="Secciones">{tabs.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>{setTab(t);setSession(null);window.scrollTo({top:0,behavior:'smooth'});}}>{t}</button>)}</nav>
    {!online&&<p className="fit-aviso" role="status">Sin conexión. Los cambios del entrenamiento quedan pendientes de envío en este dispositivo.</p>}
    <div key={`${tab}-${session}`} className="fit-tab-panel">
      {tab==='Alumnos'&&<ClientesPanel userId={userId}/>}
      {tab==='Hoy'&&<><HoyPanel userId={userId} sesionId={session} onPerfil={()=>setTab('Perfil')}/>{!session&&<><CheckinBienestar/><CuestionarioCliente/><HabitosPanel/></>}</>}
      {tab==='Calendario'&&<CalendarioFitPanel soloLectura={!professor} onEntrenar={professor?undefined:id=>{setSession(id);setTab('Hoy');}}/>}
      {tab==='Biblioteca'&&<BibliotecaProfe/>}
      {tab==='Cuestionarios'&&<CuestionariosProfe/>}
      {tab==='Progreso'&&<ProgresoPanel/>}
      {tab==='Nutrición'&&<NutricionCliente/>}
      {tab==='Chat'&&<ChatFit/>}
      {tab==='Perfil'&&<><AnamnesisForm/><PushToggle/><ManualFit rol={rol}/></>}
      {tab==='Ayuda'&&<><PushToggle/><ManualFit rol={rol}/></>}
    </div></>;
}
