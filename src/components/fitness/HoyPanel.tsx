'use client'
import { useCallback, useEffect, useState } from 'react'
import { todayLocal, parseLocalDate } from '@/lib/localDate'
import { fitApi, mensajeError } from './api'
import EntrenoModo from './EntrenoModo'
import { enviarPendientes, leerLocal } from './entrenoLocal'
import { seguirPuntero, transicion, vibrar } from './efectos'

const CACHE = (u: number) => `fit-hoy:${u}`
// La última sesión descargada queda en el celu: si entra al gimnasio sin señal, igual puede entrenar.
export default function HoyPanel({ userId, sesionId: elegidaAfuera, onPerfil, fallback }: { fallback?: React.ReactNode; userId: number; sesionId?: number | null; onPerfil: () => void }) {
  const [datos, setDatos] = useState<{ sesion: any; ultimas: any[]; atrasada?: { id: number; fecha: string; titulo: string } | null } | null>(null)
  const [entrenando, setEntrenando] = useState(false)
  const [error, setError] = useState('')
  // "Hacerla ahora" sobre la atrasada la abre acá mismo, como si la hubiera elegido del calendario.
  const [recuperar, setRecuperar] = useState<number | null>(null)
  const sesionId = recuperar ?? elegidaAfuera
  const cargar = useCallback(async () => {
    await enviarPendientes(userId)
    try {
      const d = await fitApi(sesionId ? `entreno?id=${sesionId}` : `entreno?hoy=${todayLocal()}`)
      setDatos(d); setError('')
      try { localStorage.setItem(CACHE(userId), JSON.stringify(d)) } catch { /* sin espacio */ }
    } catch (e) {
      const cache = (() => { try { return JSON.parse(localStorage.getItem(CACHE(userId)) || 'null') } catch { return null } })()
      if (cache && (!sesionId || cache.sesion?.id === sesionId)) setDatos(cache)
      else setError(mensajeError(e))
    }
  }, [userId, sesionId])
  useEffect(() => { void cargar() }, [cargar])
  useEffect(() => { if (sesionId) setEntrenando(true) }, [sesionId])

  if (error) return <p role="alert" className="fit-error">{error}</p>
  if (!datos) return <p>Cargando tu entrenamiento…</p>
  const s = datos.sesion
  if (!s && fallback) return <>{fallback}</>;
  if (!s) return <section className="fit-card fit-empty"><p className="fit-symbol">🗓️</p><h2>Todavía no tenés sesiones</h2><p>Tu profe te va a armar la primera. Mientras, completá tu anamnesis.</p><button className="fit-primary" onClick={onPerfil}>Completar mi perfil</button></section>
  if (entrenando && s.estado !== 'hecha') return <div className="lf-features"><EntrenoModo sesion={s} ultimas={datos.ultimas} mejores={(datos as any).mejores} extras={(datos as any).extras} onRecargar={() => void cargar()} userId={userId} onSalir={() => { setEntrenando(false); setRecuperar(null); if (!recuperar) void cargar() }} /></div>
  const hoy = todayLocal(), esHoy = s.fecha === hoy, pendiente = s.fecha < hoy, empezada = !!s.inicio_at || !!leerLocal(userId, s.id)
  const dia = (f: string) => parseLocalDate(f).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
  const atrasada = datos.atrasada
  const ejercicios = s.bloques.reduce((n: number, b: any) => n + b.ejercicios.length, 0)
  const empezar = () => { vibrar(20); transicion(() => setEntrenando(true)) }
  const datosHero = [
    { n: ejercicios, t: ejercicios === 1 ? 'ejercicio' : 'ejercicios' },
    { n: s.bloques.length, t: s.bloques.length === 1 ? 'bloque' : 'bloques' },
    ...(s.duracion_plan_min ? [{ n: s.duracion_plan_min, t: 'min' }] : []),
    ...(s.hora ? [{ n: s.hora.slice(0, 5), t: 'hora' }] : []),
  ]
  return <div className="lf-features">{atrasada && <div className="fit-card fit-atrasada" role="status">
    <p><strong>Te quedó pendiente la del {dia(atrasada.fecha).split(',')[0]}</strong><span>{atrasada.titulo} · si la hacés hoy, queda registrada hoy.</span></p>
    <button onClick={() => { vibrar(20); setDatos(null); setRecuperar(atrasada.id) }}>Hacerla ahora</button></div>}
  <section className={`fit-card fit-hoy fit-hero${s.estado === 'hecha' ? ' fit-hero-hecha' : ''}`} onPointerMove={seguirPuntero}>
    <div className="fit-hero-luz" aria-hidden />
    <p className="fit-eyebrow">{esHoy ? <><span className="fit-vivo" aria-hidden />Hoy te toca</> : pendiente ? `Te quedó pendiente · ${dia(s.fecha)}` : `Tu próxima sesión · ${dia(s.fecha)}`}</p>
    <h2 className="fit-hero-titulo">{s.titulo}</h2>
    {s.objetivo && <p>{s.objetivo}</p>}
    <ul className="fit-hero-datos">{datosHero.map((d, i) => <li key={d.t} style={{ ['--i' as any]: i }}><strong>{d.n}</strong><span>{d.t}</span></li>)}</ul>
    {s.estado === 'hecha' ? <p className="fit-done fit-hero-ok"><span aria-hidden>✓</span> Ya la hiciste. ¡Bien ahí!</p>
      : <button className="fit-primary fit-grande fit-cta" onClick={empezar}><span>{empezada ? 'Continuar' : esHoy ? 'Empezar' : pendiente ? 'Hacerla hoy' : 'Empezar igual'}</span><span aria-hidden className="fit-cta-flecha">→</span></button>}
  </section></div>
}
