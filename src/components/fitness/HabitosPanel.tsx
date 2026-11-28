'use client'
import { useEffect, useState } from 'react'
import { todayLocal } from '@/lib/localDate'
import { fitApi, mensajeError } from './api'
export default function HabitosPanel({ clienteId }: { clienteId?: number }) {
  const [fecha, setFecha] = useState(todayLocal())
  const [vasos, setVasos] = useState('0'), [sueno, setSueno] = useState('')
  const [cargando, setCargando] = useState(true), [guardando, setGuardando] = useState(false)
  const [cargado, setCargado] = useState(false)
  const [error, setError] = useState(''), [aviso, setAviso] = useState('')
  useEffect(() => {
    let activo = true; setCargando(true); setCargado(false); setError(''); setAviso('')
    fitApi(`habitos?fecha=${fecha}${clienteId ? `&cliente_id=${clienteId}` : ''}`).then(d => {
      if (activo) { setCargado(true); setVasos(String(d.habitos?.vasos ?? 0)); setSueno(d.habitos?.sueno == null ? '' : String(d.habitos.sueno)); setAviso(d.habitos ? '' : 'Sin registro para este día.') }
    }).catch(e => { if (activo) setError(mensajeError(e)) }).finally(() => { if (activo) setCargando(false) })
    return () => { activo = false }
  }, [fecha, clienteId])
  return <section className="fit-card"><h2>Hidratación y descanso</h2>
    <label className="fit-form">Día<input type="date" max={todayLocal()} value={fecha} disabled={guardando} onChange={e => { if (e.target.value) setFecha(e.target.value) }} /></label>
    {error && <p role="alert" className="fit-error">{error}</p>}{aviso && <p role="status">{aviso}</p>}
    {cargando ? <p>Cargando hábitos…</p> : <form className="fit-form" onSubmit={async e => {
      e.preventDefault(); setGuardando(true); setAviso(''); setError('')
      try { await fitApi('habitos', 'POST', { fecha, vasos: Number(vasos), sueno: sueno === '' ? null : Number(sueno) }); setAviso('Hábitos guardados.') } catch (e) { setError(mensajeError(e)) } finally { setGuardando(false) }
    }}><fieldset disabled={!!clienteId || guardando || !cargado}><div className="fit-filters">
      <label>Vasos de agua (250 ml)<input type="number" required min={0} max={50} step={1} value={vasos} onChange={e => setVasos(e.target.value)} /></label>
      <label>Horas de sueño (opcional)<input type="number" min={0} max={24} step={0.25} value={sueno} onChange={e => setSueno(e.target.value)} /></label>
      </div>{!clienteId && <button className="fit-primary">{guardando ? 'Guardando…' : 'Guardar hábitos'}</button>}</fieldset></form>}
  </section>
}
