'use client'
import { useEffect, useState } from 'react'
import type { Pregunta, Respuesta } from '@/lib/fitness/cuestionarios'
import { fitApi, mensajeError } from './api'
import { vibrar } from './efectos'

// Los cuestionarios que mandó el profe: una pregunta por pantalla, como una
// conversación. Tocar una opción avanza sola; el texto y el número esperan
// «Siguiente». Al terminar, un tilde y listo.

type Pendiente = { envio_id: number; titulo: string; descripcion: string; preguntas: Pregunta[] }

export default function CuestionarioCliente() {
  const [pendientes, setPendientes] = useState<Pendiente[]>([])
  const [abierto, setAbierto] = useState<Pendiente | null>(null)
  const [paso, setPaso] = useState(0)
  const [r, setR] = useState<Record<string, Respuesta>>({})
  const [enviando, setEnviando] = useState(false)
  const [listo, setListo] = useState(false)
  const [error, setError] = useState('')
  const cargar = () => fitApi('cuestionarios').then(d => setPendientes(d.pendientes || [])).catch(() => setPendientes([]))
  useEffect(() => { void cargar() }, [])

  if (listo) return (
    <section className="fit-card qc qc-listo" aria-live="polite">
      <div className="qc-tilde" aria-hidden>✓</div>
      <div><h2>¡Gracias!</h2><p>Tu profe ya tiene tus respuestas.</p></div>
      <button type="button" onClick={() => { setListo(false); void cargar() }}>Listo</button>
    </section>
  )
  if (!abierto) {
    if (!pendientes.length) return null
    const q = pendientes[0]
    return (
      <section className="fit-card qc qc-aviso">
        <span className="qc-icono" aria-hidden>📝</span>
        <div className="qc-aviso-texto">
          <p className="fit-eyebrow">Tu profe te mandó {pendientes.length > 1 ? `${pendientes.length} cuestionarios` : 'un cuestionario'}</p>
          <h2>{q.titulo}</h2>
          <p>{q.descripcion || `${q.preguntas.length} preguntas · un par de minutos`}</p>
        </div>
        <button className="fit-primary" onClick={() => { setAbierto(q); setPaso(0); setR({}); setError('') }}>Responder</button>
      </section>
    )
  }

  const p = abierto.preguntas[paso]
  const total = abierto.preguntas.length
  const valor = r[p.id]
  const respondida = valor !== undefined && valor !== null && valor !== ''
  const ultima = paso === total - 1
  const responder = (v: Respuesta, avanzar = true) => {
    vibrar(6); setR(x => ({ ...x, [p.id]: v })); setError('')
    if (avanzar && !ultima) setTimeout(() => setPaso(n => Math.min(total - 1, n + 1)), 260)
  }
  async function enviar() {
    setEnviando(true); setError('')
    try {
      await fitApi('cuestionarios', 'PATCH', { envio_id: abierto!.envio_id, respuestas: r })
      vibrar([10, 40, 10]); setAbierto(null); setListo(true)
    } catch (e) { setError(mensajeError(e)) } finally { setEnviando(false) }
  }
  const escala = p.tipo === 'escala' ? Array.from({ length: p.max - p.min + 1 }, (_, i) => p.min + i) : []

  return (
    <section className="fit-card qc qc-paso" aria-labelledby="qc-pregunta">
      <div className="qc-progreso" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={paso + 1} aria-label={`Pregunta ${paso + 1} de ${total}`}>
        <span style={{ width: `${(paso + (respondida ? 1 : 0)) / total * 100}%` }} />
      </div>
      <p className="fit-eyebrow">{abierto.titulo} · {paso + 1} de {total}</p>
      <div key={p.id} className="qc-cuerpo">
        <h2 id="qc-pregunta">{p.texto}{!p.requerida && <small> (opcional)</small>}</h2>
        {p.ayuda && <p className="fit-nota">{p.ayuda}</p>}
        {p.tipo === 'escala' && <>
          <div className={`qc-escala${escala.length > 6 ? ' qc-escala-larga' : ''}`} role="radiogroup" aria-label={p.texto}>
            {escala.map(n => <button key={n} type="button" role="radio" aria-checked={valor === n} className={valor === n ? 'qc-on' : undefined}
              style={{ ['--t' as any]: (n - p.min) / (p.max - p.min) }} onClick={() => responder(n)}>{n}</button>)}
          </div>
          {(p.extremos[0] || p.extremos[1]) && <div className="ck-extremos"><span>{p.extremos[0]}</span><span>{p.extremos[1]}</span></div>}
        </>}
        {p.tipo === 'sino' && <div className="qc-sino">
          <button type="button" aria-pressed={valor === true} onClick={() => responder(true)}>Sí</button>
          <button type="button" aria-pressed={valor === false} onClick={() => responder(false)}>No</button>
        </div>}
        {p.tipo === 'opcion' && <div className="qc-opciones" role="radiogroup" aria-label={p.texto}>
          {p.opciones.map(o => <button key={o} type="button" role="radio" aria-checked={valor === o} className={valor === o ? 'qc-on' : undefined} onClick={() => responder(o)}>{o}</button>)}
        </div>}
        {p.tipo === 'numero' && <label className="qc-numero"><input type="number" inputMode="decimal" autoFocus value={valor === null || valor === undefined ? '' : String(valor)}
          onChange={e => responder(e.target.value === '' ? null : Number(e.target.value), false)} />{p.unidad && <span>{p.unidad}</span>}</label>}
        {p.tipo === 'texto' && <textarea className="qc-texto" autoFocus rows={4} maxLength={1000} placeholder="Escribí acá…" value={typeof valor === 'string' ? valor : ''}
          onChange={e => responder(e.target.value, false)} />}
      </div>
      {error && <p role="alert" className="fit-error">{error}</p>}
      <div className="qc-nav">
        <button type="button" onClick={() => paso === 0 ? setAbierto(null) : setPaso(n => n - 1)}>{paso === 0 ? 'Después' : '← Anterior'}</button>
        {ultima
          ? <button type="button" className="fit-primary" disabled={enviando || (p.requerida && !respondida)} onClick={enviar}>{enviando ? 'Enviando…' : 'Enviar respuestas'}</button>
          : <button type="button" className="fit-primary" disabled={p.requerida && !respondida} onClick={() => setPaso(n => n + 1)}>Siguiente →</button>}
      </div>
    </section>
  )
}
