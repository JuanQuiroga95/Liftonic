'use client'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { ATRIBUCION, filtrarGif, opcionesDe, urlImagen, type EjercicioGif, type FiltrosGif } from '@/lib/fitness/gifdb'
import { fitApi, mensajeError } from './api'
import FotoMovimiento from './FotoMovimiento'
import type { Ejercicio } from './BibliotecaPanel'

// Catálogo de fotos gratuitas, con filtros locales y carga de a 24 ejercicios.

const POR_PAGINA = 24
// El catálogo es el mismo para todos y no cambia: se pide una vez por pestaña.
let catalogo: Promise<EjercicioGif[]> | null = null
export const cargarCatalogo = () => catalogo ??= fetch('/api/fitness/biblioteca-gif?catalogo=fotos-es-v2')
  .then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'No se pudo cargar la biblioteca de imágenes.'); return d.ejercicios as EjercicioGif[] })
  .catch(e => { catalogo = null; throw e })

type Estado = 'guardando' | 'listo' | { error: string }
const FILTROS: { campo: keyof FiltrosGif & ('zona' | 'grupo' | 'equipamiento' | 'patron'); label: string }[] = [
  { campo: 'zona', label: 'Zona' }, { campo: 'grupo', label: 'Músculo' },
  { campo: 'equipamiento', label: 'Equipamiento' }, { campo: 'patron', label: 'Movimiento' },
]

export default function BibliotecaGifPanel({ onElegir }: { onElegir?: (e: Ejercicio) => void }) {
  const [todos, setTodos] = useState<EjercicioGif[] | null>(null)
  const [importados, setImportados] = useState<Record<string, number>>({})
  const [estados, setEstados] = useState<Record<string, Estado>>({})
  const [filtros, setFiltros] = useState<FiltrosGif>({})
  const [visibles, setVisibles] = useState(POR_PAGINA)
  const [error, setError] = useState('')
  const fin = useRef<HTMLDivElement>(null)
  const seleccionando = useRef(false)
  const montado = useRef(false)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    montado.current = true
    let vigente = true
    Promise.all([cargarCatalogo(), fitApi('biblioteca-gif?importados')])
      .then(([lista, d]) => { if (vigente) { setTodos(lista); setImportados(d.importados || {}) } })
      .catch(e => { if (vigente) setError(mensajeError(e)) })
    return () => { vigente = false; montado.current = false }
  }, [])

  // El texto se filtra con un pasito de demora: escribir no espera a que se
  // re-dibuje la grilla.
  const texto = useDeferredValue(filtros.texto || '')
  const lista = useMemo(() => todos ? filtrarGif(todos, { ...filtros, texto }) : [], [todos, filtros, texto])
  useEffect(() => { setVisibles(POR_PAGINA) }, [filtros.zona, filtros.grupo, filtros.equipamiento, filtros.patron, texto])
  // Las opciones de cada filtro se cuentan sobre lo que dejan los otros filtros:
  // así nunca se ofrece una combinación vacía.
  const opciones = useMemo(() => Object.fromEntries(FILTROS.map(({ campo }) =>
    [campo, todos ? opcionesDe(filtrarGif(todos, { ...filtros, texto, [campo]: '' }), campo) : []])), [todos, filtros, texto])

  // Scroll infinito: al asomarse el final de la grilla, 24 más.
  useEffect(() => {
    const el = fin.current
    if (!el || visibles >= lista.length) return
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) setVisibles(v => v + POR_PAGINA) }, { rootMargin: '600px 0px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [visibles, lista.length])

  async function sumar(e: EjercicioGif) {
    if (seleccionando.current) return
    seleccionando.current = true
    setOcupado(true)
    setEstados(s => ({ ...s, [e.ref]: 'guardando' }))
    try {
      const r = await fitApi('biblioteca-gif', 'POST', { ref: e.ref })
      if (!montado.current) return
      setImportados(m => ({ ...m, [e.ref]: r.id }))
      if (onElegir) {
        // Recuperar la versión del profe: puede haber cambiado el nombre o el medio.
        const d = await fitApi('ejercicios')
        if (!montado.current) return
        const ejercicio = (d.ejercicios as Ejercicio[]).find(x => Number(x.id) === Number(r.id))
        if (!ejercicio) throw new Error('No se pudo recuperar el ejercicio. Intentá nuevamente.')
        onElegir(ejercicio)
      }
      setEstados(s => ({ ...s, [e.ref]: 'listo' }))
    } catch (err) { setEstados(s => ({ ...s, [e.ref]: { error: mensajeError(err) } })) }
    finally { seleccionando.current = false; if (montado.current) setOcupado(false) }
  }

  const hayFiltros = Boolean(filtros.texto || filtros.zona || filtros.grupo || filtros.equipamiento || filtros.patron)
  const cantidad = Object.keys(importados).length
  return <section className="fit-gif">
    <div className="fit-header"><h2>Biblioteca de imágenes</h2>
      {todos && <p className="fit-nota">{todos.length} ejercicios con fotos animadas e indicaciones breves en español{cantidad ? ` · ${cantidad} ya en tu biblioteca` : ''}.</p>}</div>
    {error && <p role="alert" className="fit-error">{error}</p>}

    <div className="fit-filters fit-form">
      <label>Buscar<input type="search" placeholder="Ej.: sentadilla, press mancuerna, bench press…" value={filtros.texto || ''}
        onChange={ev => setFiltros(f => ({ ...f, texto: ev.target.value }))} /></label>
      {FILTROS.map(({ campo, label }) => <label key={campo}>{label}
        <select value={filtros[campo] || ''} onChange={ev => setFiltros(f => ({ ...f, [campo]: ev.target.value }))}>
          <option value="">Todos</option>
          {opciones[campo]?.map(o => <option key={o.valor} value={o.valor}>{o.valor} ({o.n})</option>)}
        </select></label>)}
    </div>
    {todos && <p className="fit-gif-cuenta" role="status">{lista.length === todos.length ? `${lista.length} ejercicios` : `${lista.length} de ${todos.length} ejercicios`}
      {hayFiltros && <button type="button" onClick={() => setFiltros({})}>Limpiar filtros</button>}</p>}

    {!todos && !error ? <div className="fit-exercise-grid" aria-busy="true" aria-label="Cargando ejercicios">
      {Array.from({ length: 8 }, (_, i) => <article className="fit-card fit-gif-card" key={i} aria-hidden="true">
        <div className="fit-gif-media skeleton-shimmer" /><div className="fit-gif-linea skeleton-shimmer" /><div className="fit-gif-linea fit-gif-linea-corta skeleton-shimmer" />
      </article>)}
    </div> : todos && !lista.length ? <p>No hay ejercicios con esa búsqueda. Probá con otra palabra o sacá algún filtro.</p>
    : <div className="fit-exercise-grid">{lista.slice(0, visibles).map(e => <TarjetaGif key={e.ref} e={e} ocupado={ocupado} elegir={!!onElegir} importado={Boolean(importados[e.ref])} estado={estados[e.ref]} onSumar={() => void sumar(e)} />)}</div>}

    {todos && visibles < lista.length && <div ref={fin} className="fit-gif-mas">
      <button type="button" onClick={() => setVisibles(v => v + POR_PAGINA)}>Mostrar más ({lista.length - visibles} restantes)</button></div>}
    <p className="fit-gif-atribucion" title={ATRIBUCION}>Fotos de <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener noreferrer">free-exercise-db</a> · Dominio público (Unlicense).</p>
  </section>
}

function TarjetaGif({ e, importado, estado, onSumar, elegir, ocupado }: { e: EjercicioGif; importado: boolean; estado?: Estado; onSumar: () => void; elegir: boolean; ocupado: boolean }) {
  const guardando = estado === 'guardando'
  const error = typeof estado === 'object' ? estado.error : ''
  return <article className="fit-card fit-gif-card">
    <FotoMovimiento fotos={e.imagenes.map(urlImagen)} nombre={e.nombre} />
    <h3>{e.nombre}</h3>
    <p className="fit-gif-en" lang="en">{e.nombre_en}</p>
    <div className="fit-gif-badges">
      <span className="fit-badge fit-badge-grupo">{e.grupo}</span>
      <span className="fit-badge">{e.equipamiento}</span>
      {e.unilateral && <span className="fit-badge">Unilateral</span>}
    </div>
    <ol className="fit-gif-pasos" lang="es">{e.pasos.slice(0, 2).map((p, i) => <li key={i}>{p}</li>)}</ol>
    {!e.pasos.length && <p className="fit-nota">Este ejercicio no incluye instrucciones escritas.</p>}
    {e.pasos.length > 2 && <details className="fit-gif-detalle"><summary>Ver los {e.pasos.length} pasos</summary>
      <ol start={3} lang="es">{e.pasos.slice(2).map((p, i) => <li key={i}>{p}</li>)}</ol></details>}
    {error && <p role="alert" className="fit-error">{error}</p>}
    <div className="fit-card-acciones">
      {elegir ? <button type="button" className="fit-primary" disabled={ocupado} onClick={onSumar}>{guardando ? 'Agregando…' : '+ Agregar a la sesión'}</button> : importado
        ? <button type="button" disabled aria-disabled="true" className="fit-gif-listo">Añadido ✓</button>
        : <button type="button" className="fit-primary" disabled={ocupado} onClick={onSumar}>{guardando ? 'Añadiendo…' : '+ Añadir a mis ejercicios'}</button>}
    </div>
  </article>
}
