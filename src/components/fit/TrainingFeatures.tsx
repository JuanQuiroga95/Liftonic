'use client';
import { useEffect, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { enviarPendientes } from '@/components/fitness/entrenoLocal';

const loading = () => <p role="status">Cargando…</p>;
const Today = dynamic(() => import('@/components/fitness/HoyPanel'), { loading });
const Planning = dynamic(() => import('@/components/fitness/CalendarioFitPanel'), { loading });
const Programs = dynamic(() => import('@/components/fitness/ProgramasProfe'), { loading });
const StudentProgram = dynamic(() => import('@/components/fitness/ProgramaCliente'), { loading });
const Evaluations = dynamic(() => import('@/components/fitness/EvaluacionesFit'), { loading });
const Load = dynamic(() => import('@/components/fitness/CargaPanel'), { loading });
const Questionnaires = dynamic(() => import('@/components/fitness/CuestionariosProfe'), { loading });
const Answers = dynamic(() => import('@/components/fitness/CuestionarioCliente'), { loading });
const Templates = dynamic(() => import('@/components/fitness/PlantillasBiblioteca'), { loading });
const Progress = dynamic(() => import('@/components/fitness/ProgresoPanel'), { loading });
const Assistant = dynamic(() => import('@/components/fitness/AsistenteProfe'), { loading });
const Pausas = dynamic(() => import('@/components/fitness/Pausas'), { loading });
const Report = dynamic(() => import('@/components/fitness/InformeEvolucion'), { loading });

type Identity = { userId: number; clientId?: number; name: string; role: 'ALUMNO' | 'PROFESSOR' };
export function FeatureSurface({children}: {children: ReactNode}) {
  return <div className="lf-features">{children}</div>;
}
export function TrainingFeatures({section, studentId, children, sessionId, onProfile}: {
  section: 'progress' | 'pauses' | 'today' | 'planning' | 'programs' | 'evaluations' | 'load' | 'questions' | 'templates';
  studentId?: string; children?: ReactNode; sessionId?: number | null; onProfile?: () => void;
}) {
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setIdentity(null); setError('');
    fetch(`/api/fit/identity${studentId ? `?student_id=${encodeURIComponent(studentId)}` : ''}`)
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'No se pudo cargar'); return d; })
      .then(d => { if(live) setIdentity(d); }).catch(e => { if(live) setError(e.message); });
    return () => { live = false; };
  }, [studentId, attempt]);
  useEffect(() => {
    if (!identity || identity.role !== 'ALUMNO') return;
    const sync = () => { void enviarPendientes(identity.userId); };
    sync(); window.addEventListener('online', sync);
    return () => window.removeEventListener('online', sync);
  }, [identity]);
  if (error) return <><div className="fx-card" role="alert">{error} <button className="btn-ghost" onClick={() => setAttempt(n => n+1)}>Reintentar</button></div>{children}</>;
  if (!identity) return <p role="status">Cargando…</p>;
  const professor = identity.role === 'PROFESSOR';
  if (section === 'progress') return <FeatureSurface><Progress clienteId={professor ? identity.clientId : undefined} />{professor && identity.clientId && <Assistant clienteId={identity.clientId} />}</FeatureSurface>;
  if (section === 'pauses') return <FeatureSurface><Pausas clienteId={identity.clientId} /></FeatureSurface>;
  if (section === 'today') return <Today userId={identity.userId} sesionId={sessionId} onPerfil={onProfile || (() => {})} fallback={children}/>;
  return <FeatureSurface>
    {section === 'planning' && <Planning clienteId={identity.clientId} />}
    {section === 'programs' && (identity.clientId ? <StudentProgram clienteId={identity.clientId}/> : <Programs/>)}
    {section === 'evaluations' && <>{professor && identity.clientId && <Report cliente={{id:identity.clientId,nombre:identity.name}} studentId={studentId}/>}<Evaluations clienteId={identity.clientId} editable={professor}/></>}
    {section === 'load' && identity.clientId && <Load clienteId={identity.clientId}/>}
    {section === 'questions' && (professor ? <Questionnaires/> : <Answers/>)}
    {section === 'templates' && <Templates/>}
  </FeatureSurface>;
}
