'use client'
import { useEffect, useState } from 'react'
import { todayLocal } from '@/lib/localDate'
import { fitApi, mensajeError } from './api'

type Pausa = { desde: string; hasta: string; motivo: string }

export default function Pausas({ clienteId }: { clienteId?: number }) {
  const ruta = 'pausas' + (clienteId ? `?cliente_id=${clienteId}` : '')
  const [pausas, setPausas] = useState<Pausa[] | null>(null)
  const [desde, setDesde] = useState(todayLocal)
  const [hasta, setHasta] = useState(todayLocal)
  const [motivo, setMotivo] = useState('lesión')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    let vigente = true
    fitApi(ruta).then(d => { if (vigente && d.disponible) setPausas(d.pausas) })
      .catch(e => { if (vigente) setError(mensajeError(e)) })
    return () => { vigente = false }
  }, [ruta])
  async function guardar(metodo: 'POST' | 'DELETE', datos: Pausa) {
    setOcupado(true); setError('')
    try { setPausas((await fitApi(ruta, metodo, datos)).pausas) }
    catch (e) { setError(mensajeError(e)) }
    finally { setOcupado(false) }
  }
  if (!pausas) return error ? <p role="alert">{error}</p> : null
  return <details className="fit-card"><summary>Pausas por lesión o viaje</summary>
    <p>Durante la pausa, faltar a una sesión no afecta el cumplimiento ni corta la racha.</p>
    <ul>{pausas.map(p => <li key={JSON.stringify(p)}>{p.desde} al {p.hasta} · {p.motivo} <button disabled={ocupado} onClick={() => guardar('DELETE', p)}>Quitar pausa</button></li>)}</ul>
    <form className="fit-form" onSubmit={e => { e.preventDefault(); void guardar('POST', {desde, hasta, motivo}) }}>
      <label>Desde<input required type="date" value={desde} onChange={e => setDesde(e.target.value)} /></label>
      <label>Hasta inclusive<input required type="date" min={desde} value={hasta} onChange={e => setHasta(e.target.value)} /></label>
      <label>Motivo<select value={motivo} onChange={e => setMotivo(e.target.value)}><option value="lesión">Lesión</option><option value="viaje">Viaje</option></select></label>
      <button disabled={ocupado}>Guardar pausa</button>{error && <p role="alert">{error}</p>}
    </form></details>
}
