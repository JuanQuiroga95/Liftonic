'use client'
import { useState } from 'react'
import { todayLocal } from '@/lib/localDate'
import { fitApi, mensajeError } from './api'
export default function AsistenteProfe({ clienteId }: { clienteId: number }) {
  const [pregunta, setPregunta] = useState('')
  const [respuesta, setRespuesta] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  async function consultar() {
    setOcupado(true); setError(''); setRespuesta('')
    try { setRespuesta((await fitApi('asistente', 'POST', { cliente_id: clienteId, hoy: todayLocal(), pregunta })).respuesta) }
    catch (e) { setError(mensajeError(e)) } finally { setOcupado(false) }
  }
  return <details className="fit-card"><summary>Consultar al asistente de IA</summary>
    <form className="fit-form" onSubmit={e => { e.preventDefault(); void consultar() }}>
      <label>Pregunta sobre el entrenamiento de este alumno<textarea required minLength={3} maxLength={1500} value={pregunta} onChange={e => setPregunta(e.target.value)} /></label>
      <button disabled={ocupado}>{ocupado ? 'Consultando…' : 'Consultar'}</button>
    </form>{error && <p role="alert">{error}</p>}<p role="status" className="fit-prewrap">{respuesta}</p></details>
}
