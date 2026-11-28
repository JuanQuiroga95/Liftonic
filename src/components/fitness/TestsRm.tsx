'use client'
import { useEffect, useMemo, useState } from 'react'
import { parseLocalDate, todayLocal } from '@/lib/localDate'
import { cargasPorcentaje, estimarRm, REPS_MAX_ESTIMABLE, ultimosPorEjercicio, type TestRm } from '@/lib/fitness/testsRm'
import { normalizar } from '@/lib/fitness/fotoPlato'
import { fitApi, mensajeError } from './api'

const corta = (f: string) => parseLocalDate(f).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: '2-digit' })
const kg = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} kg`
type Ejercicio = { id: number; nombre: string; oculto: boolean }

// Test de RM: el profe asigna ejercicio y peso; el cliente carga las reps y ve su RM estimado.
export default function TestsRm({ clienteId, editable = false }: { clienteId?: number; editable?: boolean }) {
  const [tests, setTests] = useState<TestRm[]>([])
  const [disponible, setDisponible] = useState(true)
  const [ejercicios, setEjercicios] = useState<Ejercicio[]>([])
  const [nuevo, setNuevo] = useState({ busqueda: '', ejercicio_id: 0, kg: '', nota: '' })
  const [reps, setReps] = useState<Record<number, string>>({})
  const [recien, setRecien] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const q = clienteId ? `?cliente_id=${clienteId}` : ''
  const cargar = () => fitApi(`tests-rm${q}`).then(d => { setTests(d.tests); setDisponible(d.disponible) })
  useEffect(() => { cargar().catch(e => setError(mensajeError(e))) }, [clienteId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (editable) fitApi('ejercicios').then(d => setEjercicios(d.ejercicios.filter((e: Ejercicio) => !e.oculto))).catch(e => setError(`No se pudo cargar la biblioteca de ejercicios: ${mensajeError(e)}`)) }, [editable])

  const pendientes = tests.filter(t => !t.realizado_el)
  const resumen = useMemo(() => ultimosPorEjercicio(tests), [tests])
  // Palabra por palabra y sin tildes: "sentadilla barra" encuentra "Sentadilla trasera con barra".
  const palabras = normalizar(nuevo.busqueda).split(' ').filter(p => p.length > 1 && p !== 'con' && p !== 'de').map(p => p.length > 3 ? p.replace(/s$/, '') : p)
  const opciones = palabras.length ? ejercicios.filter(e => { const n = normalizar(e.nombre); return palabras.every(p => n.includes(p)) }).slice(0, 12) : []

  async function accion(f: () => Promise<unknown>) { setOcupado(true); setError(''); try { await f(); await cargar() } catch (e) { setError(mensajeError(e)) } finally { setOcupado(false) } }
  const asignar = (e: React.FormEvent) => { e.preventDefault(); void accion(async () => {
    const peso = Number(nuevo.kg.replace(',', '.'))
    if (!nuevo.ejercicio_id) throw new Error('Elegí el ejercicio.')
    if (!(peso > 0 && peso <= 1000)) throw new Error('Indicá un peso entre 0,5 y 1000 kg.')
    await fitApi('tests-rm', 'POST', { cliente_id: clienteId, ejercicio_id: nuevo.ejercicio_id, kg: peso, nota: nuevo.nota })
    setNuevo({ busqueda: '', ejercicio_id: 0, kg: '', nota: '' })
  }) }
  const cargarReps = (t: TestRm) => void accion(async () => {
    const n = Number(reps[t.id])
    if (!Number.isInteger(n) || n < 1 || n > 100) throw new Error('Indicá cuántas repeticiones completas hiciste (entre 1 y 100).')
    await fitApi('tests-rm', 'PATCH', { id: t.id, reps: n, fecha: todayLocal() })
    setReps(r => { const c = { ...r }; delete c[t.id]; return c }); setRecien(t.id)
  })
  const borrar = (id: number, texto: string) => { if (confirm(texto)) void accion(() => fitApi(`tests-rm?id=${id}`, 'DELETE')) }

  if (!disponible) return editable ? <section className="fit-card fit-tests-rm"><h3>Tests de RM</h3><p className="fit-nota">Se activa cuando se ejecuten las migraciones de Fitness.</p></section> : null
  if (!editable && !tests.length) return null
  return <section className="fit-card fit-tests-rm">
    <div className="fit-header"><h3>🏋️ Tests de RM</h3></div>
    <p className="fit-nota">{editable ? 'Elegí un ejercicio y el peso a levantar: tu cliente carga cuántas repeticiones completas hizo y se estima su RM.' : 'Levantá el peso indicado la mayor cantidad de repeticiones completas con buena técnica, y cargá cuántas hiciste.'} Fórmula de Brzycki hasta 10 reps y de Epley hasta {REPS_MAX_ESTIMABLE}; es una estimación.</p>
    {error && <p role="alert" className="fit-error">{error}</p>}

    {editable && <form className="fit-form fit-tests-asignar" onSubmit={asignar}><fieldset className="fit-form" disabled={ocupado}>
      <div className="fit-filters">
        <div className="fit-ej-buscar">
          <label>Ejercicio<input type="search" autoComplete="off" placeholder="Escribí para buscar, ej.: press banca" className={nuevo.ejercicio_id ? 'fit-ej-elegido' : undefined}
            value={nuevo.busqueda} onChange={e => setNuevo({ ...nuevo, busqueda: e.target.value, ejercicio_id: 0 })} /></label>
          {!nuevo.ejercicio_id && palabras.length > 0 && (opciones.length
            ? <ul className="fit-ej-opciones">{opciones.map(e => <li key={e.id}><button type="button" onClick={() => setNuevo({ ...nuevo, ejercicio_id: e.id, busqueda: e.nombre })}>{e.nombre}</button></li>)}</ul>
            : <small className="fit-ayuda">{ejercicios.length ? 'Ningún ejercicio de tu biblioteca coincide. Probá con otra palabra.' : 'Cargando la biblioteca…'}</small>)}
        </div>
        <label>Peso a levantar (kg)<input required inputMode="decimal" placeholder="Ej.: 70" value={nuevo.kg} onChange={e => setNuevo({ ...nuevo, kg: e.target.value })} /></label>
      </div>
      <label>Indicaciones (opcional)<input maxLength={500} placeholder="Ej.: entrá en calor con 2 series livianas antes" value={nuevo.nota} onChange={e => setNuevo({ ...nuevo, nota: e.target.value })} /></label>
      <div className="fit-actions"><button className="fit-primary">{ocupado ? 'Guardando…' : 'Asignar test'}</button></div>
    </fieldset></form>}

    {!!pendientes.length && <><h4>{editable ? 'Esperando resultado' : 'Tenés que hacer'}</h4><ul className="fit-tests-lista">{pendientes.map(t => {
      const n = Number(reps[t.id]), previa = reps[t.id] && Number.isInteger(n) ? estimarRm(t.kg, n) : null
      return <li key={t.id} className="fit-test-pendiente">
        <div><strong>{t.ejercicio}</strong><span className="fit-test-peso">{kg(t.kg)}</span>{t.nota && <small>{t.nota}</small>}<small>Asignado el {corta(t.asignado_el)}</small></div>
        <div className="fit-test-carga">
          <label>Repeticiones logradas<input type="number" inputMode="numeric" min={1} max={100} placeholder="Ej.: 8" value={reps[t.id] ?? ''} onChange={e => setReps({ ...reps, [t.id]: e.target.value })} /></label>
          <output className="fit-test-previa" aria-live="polite">{previa ? <>≈ <b>{kg(previa)}</b> RM</> : reps[t.id] && n > REPS_MAX_ESTIMABLE ? `Con más de ${REPS_MAX_ESTIMABLE} reps no se estima` : ' '}</output>
          <div className="fit-actions"><button className="fit-primary" disabled={ocupado || !reps[t.id]} onClick={() => cargarReps(t)}>{editable ? 'Guardar resultado' : 'Calcular mi RM'}</button>
            {editable && <button className="fit-peligro" disabled={ocupado} onClick={() => borrar(t.id, `¿Borrar el test de ${t.ejercicio}?`)}>Borrar</button>}</div>
        </div>
      </li> })}</ul></>}

    {!!resumen.length && <><h4>{editable ? 'RM por ejercicio' : 'Mis RM'}</h4><div className="fit-rm-grid">{resumen.map(r => <article key={r.ejercicio_id} className={`fit-rm-card${r.ultimo.id === recien ? ' fit-rm-nuevo' : ''}`}>
      <span className="fit-rm-ejercicio">{r.ejercicio}</span>
      <strong className="fit-rm-valor">{kg(r.ultimo.rm_estimado!)}</strong>
      <small>{kg(r.ultimo.kg)} × {r.ultimo.reps} reps · {corta(r.ultimo.realizado_el!)}</small>
      {r.cambio !== null && <small className={r.cambio > 0 ? 'fit-sube' : r.cambio < 0 ? 'fit-baja' : ''}>{r.cambio > 0 ? `▲ +${kg(r.cambio)}` : r.cambio < 0 ? `▼ ${kg(-r.cambio)}` : '= sin cambios'} vs {corta(r.anterior!.realizado_el!)}</small>}
      <details><summary>Cargas por % y historial</summary>
        <ul className="fit-rm-pct">{cargasPorcentaje(r.ultimo.rm_estimado!).map(c => <li key={c.pct}><span>{c.pct}%</span><b>{kg(c.kg)}</b></li>)}</ul>
        <ol className="fit-rm-historial">{r.historial.map(h => <li key={h.id}>{corta(h.realizado_el!)}: {kg(h.kg)} × {h.reps} → <b>{kg(h.rm_estimado!)}</b>
          {editable && <button className="fit-peligro" onClick={() => borrar(h.id, '¿Borrar este registro de RM?')}>Borrar</button>}</li>)}</ol>
      </details>
    </article>)}</div></>}
    {tests.some(t => t.realizado_el && t.rm_estimado === null) && <p className="fit-nota">Hay tests con más de {REPS_MAX_ESTIMABLE} repeticiones: quedaron registrados sin RM estimado. Para estimarlo, conviene un peso más alto.</p>}
  </section>
}
