'use client'
import { useEffect, useState } from 'react'
import { fitApi, mensajeError } from './api'
type Mensaje = { id: number; texto: string; creado_at: string; propio: boolean }
export default function ChatFit({ clienteId }: { clienteId?: number }) {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]), [texto, setTexto] = useState('')
  const [error, setError] = useState(''), [enviando, setEnviando] = useState(false), [cargando, setCargando] = useState(true)
  const url = `mensajes${clienteId ? `?cliente_id=${clienteId}` : ''}`
  useEffect(() => {
    let activo = true
    const cargar = async () => { try { const d = await fitApi(url); if (activo) { setMensajes(d.mensajes); setError('') } } catch (e) { if (activo) setError(mensajeError(e)) } finally { if (activo) setCargando(false) } }
    void cargar(); const timer = setInterval(() => { if (!document.hidden) void cargar() }, 10000)
    return () => { activo = false; clearInterval(timer) }
  }, [url])
  return <section className="fit-card"><h2>{clienteId ? 'Chat con el cliente' : 'Chat con tu coach'}</h2><p className="fit-nota">Conversación privada sobre tu entrenamiento y alimentación. Se muestran los últimos 100 mensajes.</p>
    {error && <p role="alert" className="fit-error">{error}</p>}
    <div role="log" aria-label="Conversación" style={{ maxHeight: 440, overflowY: 'auto', display: 'grid', gap: 12, margin: '16px 0' }}>
      {cargando ? <p>Cargando conversación…</p> : !mensajes.length ? <p>Todavía no hay mensajes.</p> : mensajes.map(m => <article key={m.id} className="fit-card" style={{ marginLeft: m.propio ? '10%' : 0, marginRight: m.propio ? 0 : '10%', borderColor: m.propio ? '#ff7a1a' : undefined }}><small>{m.propio ? 'Vos' : clienteId ? 'Cliente' : 'Coach'} · {new Date(m.creado_at).toLocaleString('es-AR')}</small><p className="fit-prewrap" style={{ overflowWrap: 'anywhere' }}>{m.texto}</p></article>)}
    </div>
    <form className="fit-form" onSubmit={async e => { e.preventDefault(); if (!texto.trim() || enviando) return; setEnviando(true); setError(''); try { await fitApi('mensajes', 'POST', { cliente_id: clienteId, texto }); setTexto(''); const d = await fitApi(url); setMensajes(d.mensajes) } catch (e) { setError(mensajeError(e)) } finally { setEnviando(false) } }}>
      <label>Mensaje<textarea placeholder="Escribí tu mensaje…" required maxLength={2000} value={texto} disabled={enviando} onChange={e => setTexto(e.target.value)} /></label><button className="fit-primary" disabled={enviando || !texto.trim()}>{enviando ? 'Enviando…' : 'Enviar mensaje'}</button>
    </form>
  </section>
}
