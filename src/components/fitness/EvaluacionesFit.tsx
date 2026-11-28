'use client'
import { useEffect, useState } from 'react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { achicarImagen } from '@/lib/imagen'
import { todayLocal, parseLocalDate } from '@/lib/localDate'
import { PERIMETROS, comparar, grasaNavy, type Evaluacion } from '@/lib/fitness/evaluaciones'
import { usePlanFit } from './planFit'
import { fitApi, mensajeError } from './api'
import TestsRm from './TestsRm'

const corta = (f: string) => parseLocalDate(f).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: '2-digit' })
const vacia = () => ({ fecha: todayLocal(), peso_kg: '', grasa_pct: '', masa_magra_kg: '', perimetros: {} as Record<string, string>, tests: [] as { nombre: string; valor: string; unidad: string }[], fotos: [] as string[], notas: '' })
const num = (v: string) => v === '' ? null : Number(v.replace(',', '.'))
const METRICAS = { peso_kg: 'Peso (kg)', grasa_pct: '% graso', masa_magra_kg: 'Masa magra (kg)' } as const

type ConRevision = Evaluacion & { id: number; revision?: 'pendiente' | 'revisada' | null; revisada_at?: string | null; revisada_por_nombre?: string | null }
const ESTADO_REVISION = { pendiente: 'Pendiente de revisar', revisada: 'Revisada' } as const

export default function EvaluacionesFit({ clienteId, editable = false, abrirId, onRevision }: { clienteId?: number; editable?: boolean; abrirId?: number | null; onRevision?: () => void }) {
  const [lista, setLista] = useState<ConRevision[]>([])
  const [revisionDisponible, setRevisionDisponible] = useState(false)
  const [form, setForm] = useState<ReturnType<typeof vacia> | null>(null)
  const [comp, setComp] = useState<[number, number] | null>(null)
  const [metrica, setMetrica] = useState<keyof typeof METRICAS>('peso_kg')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const { tiene } = usePlanFit()
  const q = clienteId ? `?cliente_id=${clienteId}` : ''
  const cargar = () => fitApi(`evaluaciones${q}`).then(d => { setLista(d.evaluaciones); setRevisionDisponible(!!d.revision_disponible); if (d.evaluaciones.length > 1) setComp([d.evaluaciones.at(-1).id, d.evaluaciones[0].id]) })
  useEffect(() => { cargar().catch(e => setError(mensajeError(e))) }, [clienteId]) // eslint-disable-line react-hooks/exhaustive-deps
  async function guardar(e: React.FormEvent) {
    e.preventDefault(); if (!form) return
    setOcupado(true); setError('')
    try {
      await fitApi('evaluaciones', 'POST', { cliente_id: clienteId, fecha: form.fecha, peso_kg: num(form.peso_kg), grasa_pct: num(form.grasa_pct), masa_magra_kg: num(form.masa_magra_kg),
        perimetros: Object.fromEntries(Object.entries(form.perimetros).filter(([, v]) => v !== '').map(([k, v]) => [k, num(v)])),
        tests: form.tests.filter(t => t.nombre && t.valor !== '').map(t => ({ ...t, valor: num(t.valor) })), fotos: form.fotos, notas: form.notas })
      setForm(null); await cargar()
    } catch (e) { setError(mensajeError(e)) } finally { setOcupado(false) }
  }
  // Revisión explícita: el profe decide; quién y cuándo lo guarda el servidor.
  async function revisar(id: number, revision: 'pendiente' | 'revisada') {
    setError('')
    try { await fitApi('evaluaciones', 'PATCH', { id, revision }); await cargar(); onRevision?.() } catch (e) { setError(mensajeError(e)) }
  }
  useEffect(() => { if (abrirId) document.getElementById(`fit-eval-${abrirId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }, [abrirId, lista])
  const serie = [...lista].reverse().filter(e => e[metrica] !== null).map(e => ({ fecha: corta(e.fecha), valor: e[metrica] }))
  const a = lista.find(e => e.id === comp?.[0]), b = lista.find(e => e.id === comp?.[1])
  return <section className="fit-evaluaciones">
    <div className="fit-header"><h2>Evaluaciones</h2>{editable && !form && <button className="fit-primary" onClick={() => setForm(vacia())}>+ Nueva evaluación</button>}</div>
    {error && <p role="alert" className="fit-error">{error}</p>}
    <TestsRm clienteId={clienteId} editable={editable} />
    {form && <form className="fit-card fit-form" onSubmit={guardar}><fieldset className="fit-form" disabled={ocupado}>
      <div className="fit-filters"><label>Fecha<input type="date" required max={todayLocal()} value={form.fecha} onChange={e => setForm({ ...form, fecha: e.target.value })} /></label>
        {(Object.keys(METRICAS) as (keyof typeof METRICAS)[]).map(k => <label key={k}>{METRICAS[k]}<input placeholder="—" inputMode="decimal" value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} /></label>)}</div>
      <fieldset><legend>Perímetros (cm)</legend><div className="fit-filters">{PERIMETROS.map(p => <label key={p}>{p}<input placeholder="cm" inputMode="decimal" value={form.perimetros[p] || ''} onChange={e => setForm({ ...form, perimetros: { ...form.perimetros, [p]: e.target.value } })} /></label>)}</div>
        {tiene('grasa') && <CalculoGrasa perimetros={form.perimetros} peso={num(form.peso_kg)} onUsar={(grasa, magra) => setForm({ ...form, grasa_pct: String(grasa), masa_magra_kg: magra === null ? form.masa_magra_kg : String(magra) })} />}</fieldset>
      <fieldset><legend>Tests (salto, movilidad, 1RM real…) · para estimar el RM desde reps usá «Tests de RM»</legend>{form.tests.map((t, i) => <div className="fit-filters" key={i}>
        <label>Test<input placeholder="Ej.: Salto CMJ" value={t.nombre} maxLength={80} onChange={e => setForm({ ...form, tests: form.tests.map((x, j) => j === i ? { ...x, nombre: e.target.value } : x) })} /></label>
        <label>Valor<input placeholder="Ej.: 32" inputMode="decimal" value={t.valor} onChange={e => setForm({ ...form, tests: form.tests.map((x, j) => j === i ? { ...x, valor: e.target.value } : x) })} /></label>
        <label>Unidad<input value={t.unidad} maxLength={20} placeholder="kg, cm, seg" onChange={e => setForm({ ...form, tests: form.tests.map((x, j) => j === i ? { ...x, unidad: e.target.value } : x) })} /></label></div>)}
        <button type="button" onClick={() => setForm({ ...form, tests: [...form.tests, { nombre: '', valor: '', unidad: '' }] })}>+ Test</button></fieldset>
      <label>Fotos de progreso (privadas, hasta 4)<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={async e => {
        const archivos = Array.from(e.target.files || []).slice(0, 4 - form.fotos.length)
        try { const fotos = await Promise.all(archivos.map(f => achicarImagen(f, 900))); setForm(v => v ? { ...v, fotos: [...v.fotos, ...fotos] } : v) } catch (err) { setError(mensajeError(err)) } }} /></label>
      {!!form.fotos.length && <div className="fit-fotos">{form.fotos.map((f, i) => <img key={i} src={f} alt={`Foto ${i + 1}`} />)}</div>}
      <label>Notas<textarea placeholder="Observaciones de la evaluación, sensaciones, próximos pasos…" maxLength={3000} value={form.notas} onChange={e => setForm({ ...form, notas: e.target.value })} /></label>
      <div className="fit-actions"><button className="fit-primary">{ocupado ? 'Guardando…' : 'Guardar evaluación'}</button><button type="button" onClick={() => setForm(null)}>Cancelar</button></div>
    </fieldset></form>}
    {!lista.length && !form && <p>{editable ? 'Cargá la primera evaluación para empezar a comparar.' : 'Tu profe todavía no cargó evaluaciones.'}</p>}
    {serie.length > 1 && <><label className="fit-form">Evolución de<select value={metrica} onChange={e => setMetrica(e.target.value as keyof typeof METRICAS)}>{Object.entries(METRICAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <div className="fit-chart" role="img" aria-label={`${METRICAS[metrica]}: ${serie.map(s => `${s.fecha} ${s.valor}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height={200}><LineChart data={serie} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#2a2a2a" /><XAxis dataKey="fecha" stroke="#8a8a8a" fontSize={12} tickLine={false} axisLine={false} /><YAxis stroke="#8a8a8a" fontSize={12} tickLine={false} axisLine={false} width={48} domain={['auto', 'auto']} />
          <Tooltip contentStyle={{ background: '#1b1b1b', border: '1px solid #2a2a2a', borderRadius: 10 }} cursor={{ stroke: '#8a8a8a' }} />
          <Line dataKey="valor" name={METRICAS[metrica]} stroke="#ff7a1a" strokeWidth={2} dot={{ r: 4, fill: '#ff7a1a', stroke: '#121212', strokeWidth: 2 }} /></LineChart></ResponsiveContainer></div></>}
    {lista.length > 1 && comp && <><h3>Comparar</h3><div className="fit-filters fit-form">
      {[0, 1].map(i => <label key={i}>{i ? 'Después' : 'Antes'}<select value={comp[i]} onChange={e => setComp(i ? [comp[0], Number(e.target.value)] : [Number(e.target.value), comp[1]])}>{lista.map(e => <option key={e.id} value={e.id}>{corta(e.fecha)}</option>)}</select></label>)}</div>
      {a && b && <table className="fit-table"><thead><tr><th>Medida</th><th>{corta(a.fecha)}</th><th>{corta(b.fecha)}</th><th>Diferencia</th></tr></thead><tbody>
        {comparar(a, b).map(r => <tr key={r.clave}><td>{r.etiqueta}</td><td>{r.antes ?? '—'} {r.antes !== null && r.unidad}</td><td>{r.despues ?? '—'} {r.despues !== null && r.unidad}</td>
          <td className={r.diff && r.sentido ? (Math.sign(r.diff) === r.sentido ? 'fit-sube' : 'fit-baja') : ''}>{r.diff === null ? '—' : `${r.diff > 0 ? '+' : ''}${r.diff} ${r.unidad}`}</td></tr>)}</tbody></table>}</>}
    {editable && !revisionDisponible && !!lista.length && <p className="fit-nota">La revisión de evaluaciones se activa cuando se ejecuten las migraciones de Fitness.</p>}
    {lista.map(e => <details key={e.id} id={`fit-eval-${e.id}`} className="fit-history" open={abrirId === e.id || undefined}><summary>{corta(e.fecha)}{e.peso_kg !== null && ` · ${e.peso_kg} kg`}{e.grasa_pct !== null && ` · ${e.grasa_pct}%`}
      {editable && revisionDisponible && e.revision && <span className={`fit-revision fit-revision-${e.revision}`}>{ESTADO_REVISION[e.revision]}</span>}</summary>
      {editable && revisionDisponible && <div className="fit-revision-acciones">
        {e.revision === 'revisada' ? <><p className="fit-nota">Revisada{e.revisada_por_nombre ? ` por ${e.revisada_por_nombre}` : ''}{e.revisada_at ? ` el ${new Date(e.revisada_at).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}.</p><button onClick={() => void revisar(e.id, 'pendiente')}>Volver a pendiente</button></>
          : e.revision === 'pendiente' ? <button className="fit-primary" onClick={() => void revisar(e.id, 'revisada')}>Marcar revisada</button>
          : <><p className="fit-nota">Sin estado de revisión (cargada antes de que existiera).</p><button onClick={() => void revisar(e.id, 'pendiente')}>Marcar pendiente</button><button onClick={() => void revisar(e.id, 'revisada')}>Marcar revisada</button></>}
      </div>}
      {!!e.fotos.length && <div className="fit-fotos">{e.fotos.map((f, i) => <img key={i} src={f} alt={`Foto de progreso ${i + 1}`} />)}</div>}
      {!!e.tests.length && <ul>{e.tests.map((t, i) => <li key={i}>{t.nombre}: {t.valor} {t.unidad}</li>)}</ul>}
      {e.notas && <p className="fit-prewrap">{e.notas}</p>}
      {editable && <button onClick={async () => { if (!confirm(`¿Borrar la evaluación del ${corta(e.fecha)}? No se puede deshacer.`)) return; try { await fitApi(`evaluaciones?id=${e.id}`, 'DELETE'); await cargar() } catch (err) { setError(mensajeError(err)) } }}>Borrar</button>}
    </details>)}
  </section>
}

// % graso con cinta métrica (fórmula de la Marina de EE.UU.): usa los perímetros ya cargados.
function CalculoGrasa({ perimetros, peso, onUsar }: { perimetros: Record<string, string>; peso: number | null; onUsar: (grasa: number, magra: number | null) => void }) {
  const [datos, setDatos] = useState({ sexo: '', altura: '' })
  const n = (v?: string) => v ? Number(v.replace(',', '.')) : null
  const sexo = datos.sexo as 'masculino' | 'femenino'
  const grasa = datos.sexo ? grasaNavy({ sexo, altura: Number(datos.altura), cuello: n(perimetros.cuello), cintura: n(perimetros.cintura), cadera: n(perimetros.cadera) }) : null
  const magra = grasa !== null && peso ? Math.round(peso * (1 - grasa / 100) * 10) / 10 : null
  const faltan = [!perimetros.cuello && 'cuello', !perimetros.cintura && 'cintura', datos.sexo === 'femenino' && !perimetros.cadera && 'cadera'].filter(Boolean)
  return <div className="fit-grasa-calc">
    <p className="fit-eyebrow">📏 % graso desde las medidas</p>
    <div className="fit-filters"><label>Sexo para la fórmula<select value={datos.sexo} onChange={e => setDatos({ ...datos, sexo: e.target.value })}><option value="">Elegir</option><option value="masculino">Masculino</option><option value="femenino">Femenino</option></select></label>
      <label>Altura (cm)<input inputMode="decimal" placeholder="Ej.: 172" value={datos.altura} onChange={e => setDatos({ ...datos, altura: e.target.value })} /></label></div>
    {grasa !== null ? <div className="fit-grasa-resultado"><p role="status"><strong>{grasa}% graso</strong>{magra !== null && ` · ${magra} kg de masa magra`}</p>
      <button type="button" onClick={() => onUsar(grasa, magra)}>Usar en la evaluación</button></div>
      : <small className="fit-ayuda">{!datos.sexo || !datos.altura ? 'Completá sexo y altura.' : faltan.length ? `Cargá el perímetro de ${faltan.join(' y ')}.` : 'Revisá las medidas: no dan un resultado posible.'}</small>}
    <small className="fit-ayuda">Estimación con cinta (±3–4 puntos): ideal para seguir la tendencia midiendo siempre igual. Cintura a la altura del ombligo; cuello debajo de la nuez.</small>
  </div>
}
