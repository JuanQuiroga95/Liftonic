'use client'
import { useEffect, useState } from 'react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { TIPOS_PREGUNTA, ETIQUETA_TIPO, CUESTIONARIOS_SUGERIDOS, type Pregunta, type Cuestionario, type TipoPregunta } from '@/lib/fitness/cuestionarios'
import { parseLocalDate } from '@/lib/localDate'
import { fitApi, mensajeError } from './api'

// Cuestionarios del profe: armarlos (con la vista del celular al lado, tal cual
// la ve el cliente), mandarlos y leer las respuestas pregunta por pregunta.

type Fila = { id: number; titulo: string; descripcion: string; preguntas: Pregunta[]; enviados: number; respondidos: number; ultimo_envio: string | null }
const nuevaPregunta = (tipo: TipoPregunta, n: number): Pregunta => ({
  id: `p${Date.now().toString(36).slice(-6)}${n}`, tipo, texto: '', ayuda: '', requerida: tipo !== 'texto',
  min: 1, max: 5, extremos: ['', ''], opciones: tipo === 'opcion' ? ['', ''] : [], unidad: '',
})
const corta = (f: string) => parseLocalDate(String(f).slice(0, 10)).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })

export default function CuestionariosProfe() {
  const [lista, setLista] = useState<Fila[] | null>(null)
  const [disponible, setDisponible] = useState(true)
  const [editor, setEditor] = useState<(Cuestionario & { id?: number }) | null>(null)
  const [detalle, setDetalle] = useState<number | null>(null)
  const [error, setError] = useState('')
  const cargar = () => fitApi('cuestionarios').then(d => { setLista(d.cuestionarios || []); setDisponible(d.disponible !== false) })
    .catch(e => { const m = mensajeError(e); setLista([]); if (/migraciones/.test(m)) setDisponible(false); else setError(m) })
  useEffect(() => { void cargar() }, [])

  if (!disponible) return <section className="fit-card"><p className="fit-nota">Los cuestionarios se activan cuando se ejecuten las migraciones de Fitness.</p></section>
  if (editor) return <Editor inicial={editor} onCerrar={guardado => { setEditor(null); if (guardado) void cargar() }} />
  if (detalle) return <Detalle id={detalle} onVolver={() => { setDetalle(null); void cargar() }} onEditar={q => { setDetalle(null); setEditor(q) }} />

  return (
    <section className="qp">
      <header className="fit-header"><div><p className="fit-eyebrow">Seguimiento</p><h2>Cuestionarios</h2></div>
        <button className="fit-primary" onClick={() => setEditor({ titulo: '', descripcion: '', preguntas: [nuevaPregunta('escala', 0)] })}>+ Nuevo cuestionario</button></header>
      {error && <p role="alert" className="fit-error">{error}</p>}
      <div className="qp-sugeridos">
        <span className="fit-nota">Empezá con uno armado:</span>
        {CUESTIONARIOS_SUGERIDOS.map(s => <button key={s.titulo} type="button" onClick={() => setEditor(structuredClone(s))}>✨ {s.titulo}</button>)}
      </div>
      {lista === null ? <p>Cargando…</p> : !lista.length ? (
        <section className="fit-card fit-empty"><p className="fit-symbol">📝</p><h3>Todavía no armaste cuestionarios</h3><p>Creá uno o usá un sugerido: lo mandás a tus clientes y ves cómo evolucionan sus respuestas.</p></section>
      ) : (
        <div className="qp-grilla">{lista.map(q => {
          const tasa = q.enviados ? Math.round(q.respondidos / q.enviados * 100) : null
          return (
            <button key={q.id} type="button" className="fit-card qp-tarjeta" onClick={() => setDetalle(q.id)}>
              <div className="qp-tarjeta-cab"><strong>{q.titulo}</strong><span className="qp-tasa" style={{ ['--p' as any]: tasa ?? 0 }} title="Respondidos">{tasa === null ? '—' : `${tasa}%`}</span></div>
              <p>{q.descripcion || `${q.preguntas.length} preguntas`}</p>
              <div className="qp-tipos">{q.preguntas.slice(0, 8).map(p => <span key={p.id} title={ETIQUETA_TIPO[p.tipo].label}>{ETIQUETA_TIPO[p.tipo].icono}</span>)}</div>
              <small>{q.enviados ? `${q.respondidos}/${q.enviados} respondidos${q.ultimo_envio ? ` · último envío ${corta(q.ultimo_envio)}` : ''}` : 'Sin enviar todavía'}</small>
            </button>
          )
        })}</div>
      )}
    </section>
  )
}

function Editor({ inicial, onCerrar }: { inicial: Cuestionario & { id?: number }; onCerrar: (guardado: boolean) => void }) {
  const [q, setQ] = useState(inicial)
  const [activa, setActiva] = useState(0)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const cambiar = (i: number, c: Partial<Pregunta>) => setQ(v => ({ ...v, preguntas: v.preguntas.map((p, j) => j === i ? { ...p, ...c } : p) }))
  const mover = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= q.preguntas.length) return
    setQ(v => { const ps = [...v.preguntas]; [ps[i], ps[j]] = [ps[j], ps[i]]; return { ...v, preguntas: ps } }); setActiva(j) }
  async function guardar() {
    setGuardando(true); setError('')
    try {
      const datos = { ...q, preguntas: q.preguntas.map(p => ({ ...p, opciones: p.opciones.map(o => o.trim()).filter(Boolean) })) }
      if (q.id) await fitApi('cuestionarios', 'PUT', datos); else await fitApi('cuestionarios', 'POST', datos)
      onCerrar(true)
    } catch (e) { setError(mensajeError(e)) } finally { setGuardando(false) }
  }
  const p = q.preguntas[activa]
  return (
    <section className="qp-editor">
      <div className="qp-editor-form">
        <header className="fit-header"><h2>{q.id ? 'Editar cuestionario' : 'Nuevo cuestionario'}</h2>
          <div className="fit-actions"><button type="button" onClick={() => onCerrar(false)}>Cancelar</button>
            <button className="fit-primary" disabled={guardando || q.titulo.trim().length < 2} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar'}</button></div></header>
        {error && <p role="alert" className="fit-error">{error}</p>}
        <div className="fit-form">
          <label>Título<input value={q.titulo} maxLength={150} placeholder="Ej.: Cierre de semana" onChange={e => setQ({ ...q, titulo: e.target.value })} /></label>
          <label>Para qué es (lo ve el cliente)<input value={q.descripcion} maxLength={1000} placeholder="Ej.: Dos minutos para ajustar tu próxima semana" onChange={e => setQ({ ...q, descripcion: e.target.value })} /></label>
        </div>
        <ol className="qp-preguntas">{q.preguntas.map((x, i) => (
          <li key={x.id} className={`fit-card qp-pregunta${i === activa ? ' qp-activa' : ''}`} onClick={() => setActiva(i)}>
            <div className="qp-pregunta-cab">
              <span className="qp-num">{i + 1}</span>
              <select aria-label="Tipo de pregunta" value={x.tipo} onChange={e => cambiar(i, { ...nuevaPregunta(e.target.value as TipoPregunta, i), id: x.id, texto: x.texto })}>
                {TIPOS_PREGUNTA.map(t => <option key={t} value={t}>{ETIQUETA_TIPO[t].icono} {ETIQUETA_TIPO[t].label}</option>)}
              </select>
              <div className="qp-orden"><button type="button" aria-label="Subir" disabled={i === 0} onClick={e => { e.stopPropagation(); mover(i, -1) }}>↑</button>
                <button type="button" aria-label="Bajar" disabled={i === q.preguntas.length - 1} onClick={e => { e.stopPropagation(); mover(i, 1) }}>↓</button>
                <button type="button" aria-label="Quitar pregunta" disabled={q.preguntas.length === 1} onClick={e => { e.stopPropagation(); setQ(v => ({ ...v, preguntas: v.preguntas.filter((_, j) => j !== i) })); setActiva(Math.max(0, i - 1)) }}>✕</button></div>
            </div>
            <input className="qp-texto" value={x.texto} maxLength={240} placeholder="Escribí la pregunta" onChange={e => cambiar(i, { texto: e.target.value })} />
            {i === activa && <div className="qp-opciones-preg">
              {x.tipo === 'escala' && <div className="fit-filters">
                <label>De<select value={x.min} onChange={e => cambiar(i, { min: Number(e.target.value) })}>{[0, 1].map(n => <option key={n}>{n}</option>)}</select></label>
                <label>a<select value={x.max} onChange={e => cambiar(i, { max: Number(e.target.value) })}>{[3, 4, 5, 7, 10].map(n => <option key={n}>{n}</option>)}</select></label>
                <label>Extremo bajo<input value={x.extremos[0]} maxLength={30} placeholder="Ej.: Nada" onChange={e => cambiar(i, { extremos: [e.target.value, x.extremos[1]] })} /></label>
                <label>Extremo alto<input value={x.extremos[1]} maxLength={30} placeholder="Ej.: Muchísimo" onChange={e => cambiar(i, { extremos: [x.extremos[0], e.target.value] })} /></label>
              </div>}
              {x.tipo === 'opcion' && <div className="qp-lista-opciones">
                {x.opciones.map((o, k) => <div key={k} className="qp-opcion"><input value={o} maxLength={80} placeholder={`Opción ${k + 1}`} onChange={e => cambiar(i, { opciones: x.opciones.map((v, j) => j === k ? e.target.value : v) })} />
                  <button type="button" aria-label="Quitar opción" disabled={x.opciones.length <= 2} onClick={() => cambiar(i, { opciones: x.opciones.filter((_, j) => j !== k) })}>✕</button></div>)}
                <button type="button" disabled={x.opciones.length >= 10} onClick={() => cambiar(i, { opciones: [...x.opciones, ''] })}>+ Opción</button>
              </div>}
              {x.tipo === 'numero' && <label className="fit-form">Unidad (opcional)<input value={x.unidad} maxLength={15} placeholder="Ej.: kg, horas" onChange={e => cambiar(i, { unidad: e.target.value })} /></label>}
              <label className="fit-toggle"><input type="checkbox" checked={x.requerida} onChange={e => cambiar(i, { requerida: e.target.checked })} /> Obligatoria</label>
            </div>}
          </li>
        ))}</ol>
        <div className="qp-agregar">{TIPOS_PREGUNTA.map(t => <button key={t} type="button" disabled={q.preguntas.length >= 30}
          onClick={() => { setQ(v => ({ ...v, preguntas: [...v.preguntas, nuevaPregunta(t, v.preguntas.length)] })); setActiva(q.preguntas.length) }}>{ETIQUETA_TIPO[t].icono} {ETIQUETA_TIPO[t].label}</button>)}</div>
      </div>
      <aside className="qp-celu" aria-label="Vista previa en el celular del cliente">
        <div className="qp-celu-marco">
          <div className="qp-celu-isla" aria-hidden />
          <div className="qp-celu-pantalla">
            <div className="qc-progreso"><span style={{ width: `${(activa + 1) / q.preguntas.length * 100}%` }} /></div>
            <p className="fit-eyebrow">{q.titulo || 'Tu cuestionario'} · {activa + 1} de {q.preguntas.length}</p>
            {p && <div key={p.id + p.tipo} className="qc-cuerpo">
              <h3>{p.texto || 'Tu pregunta aparece acá'}</h3>
              {p.tipo === 'escala' && <><div className={`qc-escala${p.max - p.min + 1 > 6 ? ' qc-escala-larga' : ''}`}>{Array.from({ length: p.max - p.min + 1 }, (_, k) => <button key={k} type="button" tabIndex={-1} style={{ ['--t' as any]: k / Math.max(1, p.max - p.min) }}>{p.min + k}</button>)}</div>
                {(p.extremos[0] || p.extremos[1]) && <div className="ck-extremos"><span>{p.extremos[0]}</span><span>{p.extremos[1]}</span></div>}</>}
              {p.tipo === 'sino' && <div className="qc-sino"><button type="button" tabIndex={-1}>Sí</button><button type="button" tabIndex={-1}>No</button></div>}
              {p.tipo === 'opcion' && <div className="qc-opciones">{p.opciones.map((o, k) => <button key={k} type="button" tabIndex={-1}>{o || `Opción ${k + 1}`}</button>)}</div>}
              {p.tipo === 'numero' && <div className="qc-numero"><input disabled placeholder="0" />{p.unidad && <span>{p.unidad}</span>}</div>}
              {p.tipo === 'texto' && <textarea className="qc-texto" disabled rows={3} placeholder="Escribí acá…" />}
            </div>}
          </div>
        </div>
        <small className="fit-nota">Así lo ve tu cliente. Tocá una pregunta a la izquierda para previsualizarla.</small>
      </aside>
    </section>
  )
}

function Detalle({ id, onVolver, onEditar }: { id: number; onVolver: () => void; onEditar: (q: Cuestionario & { id: number }) => void }) {
  const [d, setD] = useState<any>(null)
  const [clientes, setClientes] = useState<{ id: number; nombre: string; activo: boolean }[]>([])
  const [elegidos, setElegidos] = useState<number[]>([])
  const [aviso, setAviso] = useState('')
  const [error, setError] = useState('')
  const cargar = () => fitApi(`cuestionarios?id=${id}`).then(setD).catch(e => setError(mensajeError(e)))
  useEffect(() => { void cargar(); fitApi('clientes').then(c => setClientes((c.clientes || []).filter((x: any) => x.activo))).catch(() => {}) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  async function enviar() {
    setError(''); setAviso('')
    try {
      const r = await fitApi('cuestionarios', 'POST', { accion: 'enviar', id, cliente_ids: elegidos })
      setAviso(`Enviado a ${r.enviados} ${r.enviados === 1 ? 'cliente' : 'clientes'}${r.recordados ? ` · ${r.recordados} ya lo tenían pendiente (se les recordó)` : ''}.`); setElegidos([]); void cargar()
    } catch (e) { setError(mensajeError(e)) }
  }
  async function archivar() {
    if (!confirm('¿Archivar este cuestionario? Las respuestas quedan guardadas.')) return
    try { await fitApi(`cuestionarios?id=${id}`, 'DELETE'); onVolver() } catch (e) { setError(mensajeError(e)) }
  }
  if (!d) return <p>{error || 'Cargando…'}</p>
  const q = d.cuestionario
  const respondidos = (d.envios || []).filter((e: any) => e.respondido_at).length
  return (
    <section className="qp">
      <header className="fit-header"><div><button type="button" className="qp-volver" onClick={onVolver}>← Cuestionarios</button><h2>{q.titulo}</h2></div>
        <div className="fit-actions"><button type="button" onClick={() => onEditar(q)}>Editar</button><button type="button" className="fit-peligro" onClick={archivar}>Archivar</button></div></header>
      {error && <p role="alert" className="fit-error">{error}</p>}{aviso && <p role="status" className="fit-done">{aviso}</p>}
      <section className="fit-card qp-enviar">
        <h3>Enviar a clientes</h3>
        <div className="qp-chips">{clientes.map(c => <button key={c.id} type="button" aria-pressed={elegidos.includes(c.id)} onClick={() => setElegidos(v => v.includes(c.id) ? v.filter(x => x !== c.id) : [...v, c.id])}>{c.nombre}</button>)}</div>
        <div className="fit-actions"><button type="button" onClick={() => setElegidos(elegidos.length === clientes.length ? [] : clientes.map(c => c.id))}>{elegidos.length === clientes.length ? 'Ninguno' : 'Todos'}</button>
          <button className="fit-primary" disabled={!elegidos.length} onClick={enviar}>Enviar a {elegidos.length || '…'}</button></div>
      </section>
      <p className="fit-nota">{respondidos} {respondidos === 1 ? 'respuesta' : 'respuestas'} de {(d.envios || []).length} envíos.</p>
      <div className="qp-resultados">{(q.preguntas as Pregunta[]).map((p, i) => <Resultado key={p.id} n={i + 1} p={p} r={d.resumen?.[p.id]} />)}</div>
      {(d.envios || []).some((e: any) => !e.respondido_at) && <section className="fit-card"><h3>Sin responder</h3>
        <p>{(d.envios as any[]).filter(e => !e.respondido_at).map(e => `${e.cliente} (desde ${corta(e.enviado_at)})`).join(' · ')}</p></section>}
    </section>
  )
}

function Resultado({ n, p, r }: { n: number; p: Pregunta; r: any }) {
  const vacio = !r || (r.tipo === 'texto' ? !r.ultimas.length : r.tipo === 'sino' ? r.si + r.no === 0 : r.tipo === 'opcion' ? !r.conteo.some((c: any) => c.n) : r.promedio === null)
  return (
    <article className="fit-card qp-res">
      <p className="fit-eyebrow">{n} · {ETIQUETA_TIPO[p.tipo].icono} {ETIQUETA_TIPO[p.tipo].label}</p>
      <h3>{p.texto}</h3>
      {vacio ? <p className="fit-nota">Sin respuestas todavía.</p>
        : r.tipo === 'escala' || r.tipo === 'numero' ? <>
          <div className="qp-grande"><strong>{r.promedio}</strong><span>{r.tipo === 'escala' ? `promedio de ${p.min} a ${p.max}` : `promedio${p.unidad ? ` (${p.unidad})` : ''}`}</span></div>
          {r.serie.length > 1 && <div className="fit-chart" style={{ height: 120 }}><ResponsiveContainer width="100%" height={120}>
            <LineChart data={r.serie.map((s: any) => ({ ...s, fecha: corta(s.fecha) }))} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#2a2a2a" /><XAxis dataKey="fecha" stroke="#8a8a8a" fontSize={10} tickLine={false} axisLine={false} />
              <YAxis domain={p.tipo === 'escala' ? [p.min, p.max] : ['auto', 'auto']} stroke="#8a8a8a" fontSize={10} tickLine={false} axisLine={false} width={34} />
              <Tooltip contentStyle={{ background: '#1b1b1b', border: '1px solid #2a2a2a', borderRadius: 10 }} />
              <Line dataKey="promedio" name="Promedio" stroke="#ff7a1a" strokeWidth={2.5} dot={{ r: 3, fill: '#ff7a1a' }} />
            </LineChart></ResponsiveContainer></div>}
          {r.distribucion && <div className="qp-dist" aria-label="Cuántos eligieron cada valor">{r.distribucion.map((c: number, k: number) => {
            const max = Math.max(1, ...r.distribucion)
            return <div key={k}><span style={{ height: `${c / max * 100}%`, ['--t' as any]: k / Math.max(1, r.distribucion.length - 1) }} /><small>{p.min + k}</small></div>
          })}</div>}
          <ul className="qp-clientes">{r.porCliente.map((c: any) => <li key={c.cliente}><span>{c.cliente}</span><b>{c.ultimo}</b>
            {c.cambio !== null && <small className={c.cambio > 0 ? 'fit-sube' : c.cambio < 0 ? 'fit-baja' : ''}>{c.cambio > 0 ? '▲' : c.cambio < 0 ? '▼' : '='} {Math.abs(c.cambio)}</small>}</li>)}</ul>
        </> : r.tipo === 'sino' ? (
          <div className="qp-sino"><div className="qp-dona" style={{ ['--p' as any]: r.pctSi ?? 0 }}><span>{r.pctSi}%</span></div><p><b>{r.si}</b> sí · <b>{r.no}</b> no</p></div>
        ) : r.tipo === 'opcion' ? (
          <ul className="qp-barras">{r.conteo.map((c: any) => { const tot = r.conteo.reduce((s: number, x: any) => s + x.n, 0) || 1
            return <li key={c.opcion}><span>{c.opcion}</span><div><i style={{ width: `${c.n / tot * 100}%` }} /></div><b>{Math.round(c.n / tot * 100)}%</b></li> })}</ul>
        ) : (
          <ul className="qp-citas">{r.ultimas.map((t: any, k: number) => <li key={k}><blockquote>“{t.texto}”</blockquote><small>{t.cliente} · {corta(t.fecha)}</small></li>)}</ul>
        )}
    </article>
  )
}
