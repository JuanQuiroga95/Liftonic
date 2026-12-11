'use client'
import { useEffect, useMemo, useState } from 'react'
import { MUSCULOS } from '@/lib/fitness/validacion'
import { grupoDeZona, zonaDe } from '@/lib/fitness/mapaMuscular'
import { TIPOS_BLOQUE, TIPOS_SERIE, serieVacia, ajustarSeries, repsComunes, resumenSeries, etiquetaReps, seriesDesdeAtajo, segundosSerie, repsSegundos, type BloquePlan, type EjercicioPlan, type PlanSesion } from '@/lib/fitness/sesiones'
import { ETIQUETA_SERIE } from '@/lib/fitness/seriesExtra'
import { ATAJOS_INTERVALOS, ETIQUETA_BLOQUE, PREPARACION_SEG, duracionBloqueSeg, mmss, modoBloque, valoresPorTipo } from '@/lib/fitness/bloques'
import { kgDesdePct, pctDesdeKg, zonaIntensidad } from '@/lib/fitness/intensidad'
import { formatoKg } from '@/lib/fitness/entreno'
import { MiniaturaEjercicio } from './SesionVista'
import { mostrarEjercicioEnConstructor } from '@/lib/fitness/archivoEjercicio'
import type { Ejercicio } from './BibliotecaPanel'
import { fitApi, mensajeError } from './api'
import { cargarCatalogo } from './BibliotecaGifPanel'
import { filtrarGif, urlImagen, type EjercicioGif } from '@/lib/fitness/gifdb'
import FotoMovimiento from './FotoMovimiento'

// ─── Las piezas del constructor de sesiones ──────────────────────────────────
// La biblioteca al costado (se arrastra o se toca «+»), cada bloque como una
// columna con sus ejercicios en tarjetas, y el modal de cada ejercicio con sus
// series y la vista de cómo lo va a ver el cliente. SesionConstructor arma la
// pantalla con esto y se queda con el guardado.

// Letras para unir ejercicios que se hacen seguidos (biserie, triserie, superserie).
const GRUPOS_SUPERSERIE = ['A', 'B', 'C', 'D', 'E', 'F']
export const ARRASTRE_EJERCICIO = 'application/x-wp-ejercicio'
export const ARRASTRE_MOVER = 'application/x-wp-mover'
export const ARRASTRE_IMAGEN = 'application/x-wp-imagen'

// Al cambiar el tipo, el bloque trae los tiempos típicos de ese tipo (ver src/lib/fit/bloques.ts).
// En los bloques por tiempo cada ejercicio va con una sola «serie» y sin descanso propio: el
// reloj del bloque marca cuándo se trabaja y cuándo se descansa.
export function cambiarTipo(b: BloquePlan, tipo: BloquePlan['tipo']) {
  b.tipo = tipo
  Object.assign(b, valoresPorTipo(tipo, b.ejercicios.length))
  const porSeries = modoBloque(b) === 'series'
  for (const e of b.ejercicios) {
    if (porSeries) { if (!e.descanso_seg) { e.descanso_seg = 90; e.descanso_post_seg = 120 } }
    else { e.series = ajustarSeries(e.series, 1); e.descanso_seg = 0; e.descanso_post_seg = 0 }
  }
}

/** El ejercicio de la biblioteca convertido en ejercicio del bloque, con lo típico de su modo: 3×8-10 en los bloques por series. */
export function ejercicioNuevo(bl: BloquePlan, e: Pick<Ejercicio, 'id' | 'nombre' | 'video_url' | 'video_tipo'>): EjercicioPlan {
  const modo = modoBloque(bl), porTiempo = modo !== 'series'
  return { ejercicio_id: e.id, nombre: e.nombre, video_url: e.video_url, video_tipo: e.video_tipo, superserie_grupo: '', descanso_seg: porTiempo ? 0 : 90, descanso_post_seg: porTiempo ? 0 : 120, tempo: '', notas_profe: '',
    series: porTiempo ? [{ ...serieVacia(), reps_obj: modo === 'intervalos' ? '' : '10' }] : [serieVacia(), serieVacia(), serieVacia()] }
}

/** Campo numérico con su explicación abajo, como las filas de Timer Plus. Vacío = null. */
export function CampoNum({ label, ayuda, valor, min = 0, onCambiar }: { label: string; ayuda?: string; valor: number | null | undefined; min?: number; onCambiar: (v: number | null) => void }) {
  return <label>{label}<input type="number" inputMode="numeric" min={min} value={valor ?? ''} onChange={e => onCambiar(e.target.value === '' ? null : Number(e.target.value))} />{ayuda && <small className="fit-ayuda">{ayuda}</small>}</label>
}

function Inicial({ nombre }: { nombre?: string | null }) {
  return <span className="fx-inicial" aria-hidden>{(nombre || '?').trim()[0]?.toUpperCase()}</span>
}

// ─── La biblioteca al costado ─────────────────────────────────────────────────
export function BibliotecaLateral({ destino, onAgregar, onPlantilla, onImagen, ocupado, grupo: grupoExterno, onGrupo, onEjercicios }: {
  destino: string; onAgregar: (e: Ejercicio) => void; onPlantilla: (plan: PlanSesion, nombre: string) => void; onImagen: (ref: string) => void; ocupado: boolean
  /** El grupo muscular lo puede manejar el constructor: tocar un músculo del mapa filtra acá. */
  grupo?: string; onGrupo?: (g: string) => void
  /** La biblioteca ya cargada, para que el constructor sepa el grupo de cada ejercicio sin pedirla otra vez. */
  onEjercicios?: (e: Ejercicio[]) => void
}) {
  const [pestana, setPestana] = useState<'ejercicios' | 'imagenes' | 'plantillas'>('ejercicios')
  const [imagenes, setImagenes] = useState<EjercicioGif[] | null>(null)
  const [ejercicios, setEjercicios] = useState<Ejercicio[] | null>(null)
  const [plantillas, setPlantillas] = useState<{ id: number; nombre: string; sesiones: { dia: number; plan: PlanSesion }[] }[] | null>(null)
  const [texto, setTexto] = useState('')
  const [grupoPropio, setGrupoPropio] = useState('')
  // Desde el mapa puede llegar una zona más fina que el grupo (Espalda media dentro de Espalda):
  // el desplegable muestra el grupo y la lista se acota a los ejercicios de esa zona.
  const zona = grupoExterno ?? grupoPropio, setGrupo = onGrupo ?? setGrupoPropio
  const grupo = grupoDeZona(zona)
  const [error, setError] = useState('')
  const [limite, setLimite] = useState(24)
  const [creandoCardio, setCreandoCardio] = useState(false)
  async function agregarCardio(nombre: string) {
    if (creandoCardio || ocupado) return
    setCreandoCardio(true); setError('')
    try {
      let lista: Ejercicio[] = (await fitApi('ejercicios')).ejercicios || []
      let ejercicio = lista.find(e => e.nombre.toLowerCase() === nombre.toLowerCase())
      if (!ejercicio) {
        const creado = await fitApi('ejercicios', 'POST', { nombre, grupo_muscular_principal: 'Cuádriceps', equipamiento: nombre === 'Bici fija' ? 'Bicicleta fija' : nombre === 'Cinta' ? 'Cinta de correr' : 'Peso corporal', objetivo: 'Trabajar la resistencia aeróbica.', descripcion: 'Seguí los tiempos y la intensidad indicados por tu profe.' })
        lista = (await fitApi('ejercicios')).ejercicios || []
        ejercicio = lista.find(e => Number(e.id) === Number(creado.id))
      }
      if (!ejercicio) throw new Error('No se pudo recuperar el ejercicio de cardio.')
      if (ejercicio.oculto) {
        await fitApi('ejercicios', 'PATCH', { id: ejercicio.id, oculto: false })
        ejercicio.oculto = false
      }
      setEjercicios(lista); onEjercicios?.(lista); onAgregar(ejercicio)
    } catch (e) { setError(mensajeError(e)) }
    finally { setCreandoCardio(false) }
  }
  useEffect(() => { setLimite(24) }, [texto, zona, pestana])
  useEffect(() => {
    if (pestana !== 'imagenes' || imagenes) return
    let vigente = true
    cargarCatalogo().then(d => { if (vigente) { setImagenes(d); setError('') } }).catch(e => { if (vigente) setError(mensajeError(e)) })
    return () => { vigente = false }
  }, [pestana, imagenes])
  useEffect(() => { fitApi('ejercicios').then(d => { setEjercicios(d.ejercicios || []); onEjercicios?.(d.ejercicios || []) }).catch(e => { setError(mensajeError(e)); setEjercicios([]) }) }, [])
  useEffect(() => { if (pestana === 'plantillas' && !plantillas) fitApi('plantillas').then(d => setPlantillas(d.plantillas || [])).catch(e => { setError(mensajeError(e)); setPlantillas([]) }) }, [pestana, plantillas])
  const lista = useMemo(() => {
    const t = texto.trim().toLowerCase()
    // Con un grupo elegido entran también los ejercicios donde ese músculo trabaja como
    // secundario (al cuádriceps: sentadilla, prensa… y también la zancada o el peso muerto),
    // pero primero los que lo tienen de principal.
    const es = (g: string | null | undefined, e: Ejercicio) => g === grupo && (zona === grupo || zonaDe(g, e.nombre) === zona)
    const principal = (e: Ejercicio) => es(e.grupo_muscular_principal, e)
    return (ejercicios || []).filter(e => mostrarEjercicioEnConstructor(e) && (!t || e.nombre.toLowerCase().includes(t)) && (!grupo || principal(e) || (e.grupos_secundarios || []).some(g => es(g, e))))
      .sort((a, b) => grupo ? Number(principal(b)) - Number(principal(a)) : 0)
  }, [ejercicios, texto, grupo, zona])
  // Con la biblioteca entera (cientos) la lista se corta: buscar es más rápido que scrollear.
  const visibles = lista.slice(0, limite)
  const fotos = useMemo(() => filtrarGif(imagenes || [], { texto, grupo }), [imagenes, texto, grupo])

  return <aside id="biblioteca-rutina" className="fx-lateral" aria-label="Biblioteca">
    <div className="fx-lateral-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={pestana === 'ejercicios'} onClick={() => setPestana('ejercicios')}>Videos y GIF propios</button>
      <button type="button" role="tab" aria-selected={pestana === 'imagenes'} onClick={() => setPestana('imagenes')}>Biblioteca de imágenes</button>
      <button type="button" role="tab" aria-selected={pestana === 'plantillas'} onClick={() => setPestana('plantillas')}>Plantillas</button>
    </div>
    {error && <p role="alert" className="fit-error">{error}</p>}
    {pestana !== 'plantillas' ? <>
      <div className="fx-buscador">
        <span aria-hidden>⌕</span>
        <input type="search" placeholder="Buscar por nombre" aria-label="Buscar ejercicio" value={texto} onChange={e => setTexto(e.target.value)} />
        <select aria-label="Grupo muscular" value={grupo} onChange={e => setGrupo(e.target.value)}><option value="">Todos</option>{MUSCULOS.map(m => <option key={m}>{m}</option>)}</select>
      </div>
      <p className="fx-lateral-destino">Arrastralo a un bloque o tocá <b>+</b> para sumarlo a <b>{destino}</b></p>
      <div className="fit-atajos" role="group" aria-label="Agregar cardio">
        {['Bici fija', 'Cinta', 'Correr'].map(nombre => <button type="button" key={nombre} disabled={ocupado || creandoCardio} onClick={() => void agregarCardio(nombre)}>+ {nombre}</button>)}
      </div>
      <div className="fx-lib-lista">
        {pestana === 'imagenes' ? <>
          {imagenes === null ? <p className="fit-nota">{error ? 'Volvé a abrir Imágenes para reintentar.' : 'Cargando imágenes…'}</p> : !fotos.length ? <p className="fit-nota">No hay imágenes con esa búsqueda.</p> : fotos.slice(0, limite).map(e => <div key={e.ref} className="fx-lib-imagen" draggable={!ocupado}
            onDragStart={ev => { ev.dataTransfer.setData(ARRASTRE_IMAGEN, e.ref); ev.dataTransfer.effectAllowed = 'copy' }}>
            <FotoMovimiento fotos={e.imagenes.map(urlImagen)} nombre={e.nombre} />
            <div className="fx-lib-item"><div className="fx-lib-texto"><b>{e.nombre}</b><small>{e.grupo} · {e.equipamiento}</small></div>
              <button type="button" className="fx-lib-mas" disabled={ocupado} aria-label={`Agregar ${e.nombre} a ${destino}`} onClick={() => onImagen(e.ref)}>+</button></div>
            <p className="fx-lib-indicacion">{e.pasos.join(' ')}</p>
          </div>)}
          {fotos.length > limite && <button type="button" onClick={() => setLimite(v => v + 24)}>Mostrar más ({fotos.length - limite} restantes)</button>}
        </> : <>
        {ejercicios === null ? <p className="fit-nota">Cargando biblioteca…</p> : !lista.length ? <p className="fit-nota">No hay ejercicios con ese nombre.</p> : visibles.map(e => (
          <div key={e.id} className="fx-lib-item" draggable
            onDragStart={ev => { ev.dataTransfer.setData(ARRASTRE_EJERCICIO, JSON.stringify({ id: e.id, nombre: e.nombre, video_url: e.video_url, video_tipo: e.video_tipo })); ev.dataTransfer.effectAllowed = 'copy' }}>
            <div className="fx-lib-mini">{e.video_url ? <MiniaturaEjercicio url={e.video_url} tipo={e.video_tipo} nombre={e.nombre} /> : <Inicial nombre={e.nombre} />}</div>
            <div className="fx-lib-texto"><b>{e.nombre}</b><small>{e.grupo_muscular_principal}{grupo && e.grupo_muscular_principal !== grupo ? ` · ${zona} secundario` : ''}{e.equipamiento ? ` · ${e.equipamiento}` : ''}</small></div>
            <button type="button" className="fx-lib-mas" aria-label={`Agregar ${e.nombre} a ${destino}`} onClick={() => onAgregar(e)}>+</button>
          </div>
        ))}
        {lista.length > visibles.length && <button type="button" onClick={() => setLimite(v => v + 24)}>Mostrar más ({lista.length - visibles.length} restantes)</button>}
        </>}
      </div>
    </> : <div className="fx-lib-lista">
      {plantillas === null ? <p className="fit-nota">Cargando plantillas…</p> : !plantillas.length ? <p className="fit-nota">Todavía no guardaste plantillas. Abajo de la sesión está «Guardar como plantilla».</p>
        : plantillas.map(p => p.sesiones.map((s, i) => (
          <button type="button" key={`${p.id}-${i}`} className="fx-plantilla" onClick={() => onPlantilla(s.plan, p.nombre)}>
            <b>{p.nombre}{p.sesiones.length > 1 ? ` · día ${i + 1}` : ''}</b>
            <small>{s.plan.bloques.length} {s.plan.bloques.length === 1 ? 'bloque' : 'bloques'} · {s.plan.bloques.reduce((n, b) => n + b.ejercicios.length, 0)} ejercicios</small>
          </button>
        )))}
    </div>}
  </aside>
}

// ─── Un bloque como columna ───────────────────────────────────────────────────
export function ColumnaBloque({ bloque: b, indice, activa, onActivar, setB, onQuitar, onAbrir, onSoltar, onSoltarImagen, onMover, onBiblioteca, bloques, onTrasladar }: {
  bloque: BloquePlan; indice: number; activa: boolean; onActivar: () => void
  setB: (f: (x: BloquePlan) => void) => void; onQuitar: () => void; onAbrir: (ei: number) => void
  onSoltar: (e: Pick<Ejercicio, 'id' | 'nombre' | 'video_url' | 'video_tipo'>) => void
  onSoltarImagen: (ref: string) => void
  bloques: BloquePlan[]; onTrasladar: (ei: number, destino: number) => void;
  onMover: (desde: { bi: number; ei: number }, posicion?: number) => void; onBiblioteca: () => void
}) {
  const [encima, setEncima] = useState(false)
  const [menu, setMenu] = useState(false)
  const modo = modoBloque(b), dur = duracionBloqueSeg(b), ciclos = Math.max(1, b.ciclos || 1)
  function soltar(ev: React.DragEvent) {
    ev.preventDefault(); setEncima(false)
    const nuevo = ev.dataTransfer.getData(ARRASTRE_EJERCICIO), mover = ev.dataTransfer.getData(ARRASTRE_MOVER)
    try {
      const imagen = ev.dataTransfer.getData(ARRASTRE_IMAGEN)
      if (imagen) onSoltarImagen(imagen)
      else if (nuevo) onSoltar(JSON.parse(nuevo))
      else if (mover) onMover(JSON.parse(mover))
    } catch { /* algo que no es un ejercicio */ }
  }
  return <section className={`fx-columna${activa ? ' fx-columna-activa' : ''}${encima ? ' fx-columna-encima' : ''}`} onClick={onActivar}
    onDragOver={ev => { if ([ARRASTRE_EJERCICIO, ARRASTRE_MOVER, ARRASTRE_IMAGEN].some(t => ev.dataTransfer.types.includes(t))) { ev.preventDefault(); setEncima(true) } }}
    onDragLeave={() => setEncima(false)} onDrop={soltar} aria-label={`Bloque ${indice + 1}`}>
    <header className="fx-columna-cab">
      <div>
        <small>Bloque {indice + 1}</small>
        <select className="fx-columna-tipo" aria-label="Tipo de bloque" value={b.tipo} onChange={e => setB(x => cambiarTipo(x, e.target.value as BloquePlan['tipo']))}>{TIPOS_BLOQUE.map(t => <option key={t} value={t}>{ETIQUETA_BLOQUE[t]}</option>)}</select>
      </div>
      <button type="button" className="fx-menu-boton" aria-label="Opciones del bloque" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋮</button>
    </header>
    {menu && <div className="fx-columna-menu fit-form">
      <label>Nombre (opcional)<input placeholder="Ej.: Activación" value={b.nombre} onChange={e => setB(x => { x.nombre = e.target.value })} /></label>
      {b.notas && <label>Notas del bloque<textarea value={b.notas} onChange={e => setB(x => { x.notas = e.target.value })} /></label>}
      <button type="button" className="fit-peligro" onClick={onQuitar}>Quitar bloque</button>
    </div>}
    {b.nombre && !menu && <p className="fx-columna-nombre">{b.nombre}</p>}

    {['entrada_calor', 'cardio', 'vuelta_calma'].includes(b.tipo) && <>
      <div className="fit-segmento" role="group" aria-label="Cómo se hace el bloque">
        <button type="button" aria-pressed={modo === 'series'} onClick={() => setB(x => { x.trabajo_seg = null; x.pausa_seg = null })}>Por ejercicio</button>
        <button type="button" aria-pressed={modo === 'intervalos'} onClick={() => setB(x => { x.trabajo_seg = x.trabajo_seg || 30; x.pausa_seg = x.pausa_seg ?? 30; x.rondas = x.rondas > 1 ? x.rondas : 10; x.ciclos = x.ciclos || 1 })}>Intermitente / por tiempo</button>
      </div>
      <p className="fit-ayuda">Por tiempo: configurá trabajo, descanso y rondas. Para cardio continuo, usá una ronda sin descanso. Los ejercicios se alternan en cada ronda.</p>
    </>}
    {b.tipo === 'circuito' && <div className="fit-segmento" role="group" aria-label="Cómo se hace el circuito">
      <button type="button" aria-pressed={modo === 'vueltas'} onClick={() => setB(x => { x.trabajo_seg = null; x.pausa_seg = null })}>Por reps</button>
      <button type="button" aria-pressed={modo === 'intervalos'} onClick={() => setB(x => { x.trabajo_seg = x.trabajo_seg || 30; x.pausa_seg = x.pausa_seg ?? 15; x.rondas = Math.max(1, x.ejercicios.length) })}>Por tiempo</button></div>}
    {modo !== 'series' && <div className="fx-columna-config fit-form">
      {modo === 'intervalos' && <><div className="fit-atajos" role="group" aria-label="Atajos de intervalos">{ATAJOS_INTERVALOS.map(a => <button type="button" key={a.nombre} aria-pressed={b.trabajo_seg === a.trabajo && b.pausa_seg === a.pausa} onClick={() => setB(x => { x.trabajo_seg = a.trabajo; x.pausa_seg = a.pausa; if (a.rondas) x.rondas = a.rondas })}>{a.nombre}</button>)}</div>
        <div className="fx-config-grilla">
          <CampoNum label="Trabajo (s)" min={1} valor={b.trabajo_seg} onCambiar={v => setB(x => { x.trabajo_seg = v || 1 })} />
          <CampoNum label="Descanso (s)" valor={b.pausa_seg} onCambiar={v => setB(x => { x.pausa_seg = v })} />
          <CampoNum label="Rondas" min={1} valor={b.rondas} onCambiar={v => setB(x => { x.rondas = Math.max(1, v || 1) })} />
          <CampoNum label="Ciclos" min={1} valor={b.ciclos ?? 1} onCambiar={v => setB(x => { x.ciclos = Math.max(1, v || 1) })} />
          {ciclos > 1 && <CampoNum label="Entre ciclos (s)" valor={b.descanso_ciclos_seg} onCambiar={v => setB(x => { x.descanso_ciclos_seg = v })} />}
        </div></>}
      {modo === 'emom' && <div className="fx-config-grilla">
        <CampoNum label="Cada (s)" min={10} valor={b.trabajo_seg ?? 60} onCambiar={v => setB(x => { x.trabajo_seg = v || 60 })} />
        <CampoNum label="Intervalos" min={1} valor={b.rondas} onCambiar={v => setB(x => { x.rondas = Math.max(1, v || 1) })} /></div>}
      {modo === 'amrap' && <div className="fx-config-grilla">
        <CampoNum label="Minutos" min={1} valor={b.trabajo_seg ? Math.round(b.trabajo_seg / 60) : null} onCambiar={v => setB(x => { x.trabajo_seg = Math.max(1, v || 1) * 60 })} /></div>}
      {modo === 'vueltas' && <div className="fx-config-grilla">
        <CampoNum label="Vueltas" min={1} valor={b.ciclos ?? 1} onCambiar={v => setB(x => { x.ciclos = Math.max(1, v || 1) })} />
        <CampoNum label="Entre vueltas (s)" valor={b.descanso_ciclos_seg} onCambiar={v => setB(x => { x.descanso_ciclos_seg = v })} /></div>}
      {dur !== null && <p className="fx-columna-dur">⏱ {mmss(dur + PREPARACION_SEG)} en total, con {PREPARACION_SEG} s de preparación</p>}
    </div>}

    <div className="fx-tarjetas">
      {!b.ejercicios.length && <p className="fx-vacio">Arrastrá acá un ejercicio</p>}
      {b.ejercicios.map((ex, ei) => {
        const unido = !!ex.superserie_grupo && b.ejercicios[ei + 1]?.superserie_grupo === ex.superserie_grupo
        return <div key={ei} className="fx-tarjeta-envoltura" onDrop={ev => {
          const dato = ev.dataTransfer.getData(ARRASTRE_MOVER)
          if (!dato) return
          ev.preventDefault(); ev.stopPropagation(); setEncima(false)
          try { onMover(JSON.parse(dato), ei) } catch { /* arrastre externo */ }
        }}>
          <button type="button" className="fx-tarjeta" draggable
            onDragStart={ev => { ev.stopPropagation(); ev.dataTransfer.setData(ARRASTRE_MOVER, JSON.stringify({ bi: indice, ei })); ev.dataTransfer.effectAllowed = 'move' }}
            onClick={ev => { ev.stopPropagation(); onActivar(); onAbrir(ei) }}>
            <span className="fx-tarjeta-mini">{ex.video_url ? <MiniaturaEjercicio url={ex.video_url} tipo={ex.video_tipo} nombre={ex.nombre} /> : <Inicial nombre={ex.nombre} />}</span>
            <span className="fx-tarjeta-texto"><b>{ex.nombre || `Ejercicio ${ex.ejercicio_id}`}</b><small>{ex.superserie_grupo ? `${ex.superserie_grupo} · ` : ''}{resumenSeries(ex, modo !== 'series')}</small></span>
          </button>
          <div className="fx-orden-ejercicio">
            <button type="button" aria-label={`Subir ${ex.nombre}`} disabled={ei === 0} onClick={() => onMover({ bi: indice, ei }, ei - 1)}>↑</button>
            <button type="button" aria-label={`Bajar ${ex.nombre}`} disabled={ei === b.ejercicios.length - 1} onClick={() => onMover({ bi: indice, ei }, ei + 1)}>↓</button>
            <select aria-label={`Mover ${ex.nombre} a otro bloque`} value="" onChange={e => { if (e.target.value !== '') onTrasladar(ei, Number(e.target.value)) }}>
              <option value="">Mover a bloque…</option>{bloques.map((bl, n) => n !== indice && <option key={n} value={n}>{n + 1} · {bl.nombre || ETIQUETA_BLOQUE[bl.tipo]}</option>)}
            </select>
          </div>
          {unido && <span className="fx-cadena" title={`${ex.superserie_grupo}: se hacen seguidos`} aria-label="Unido con el siguiente">🔗</span>}
        </div>
      })}
    </div>
    <button type="button" className="fx-columna-agregar" onClick={ev => { ev.stopPropagation(); onActivar(); onBiblioteca() }}>+ Ejercicio</button>
  </section>
}

// ─── El modal de un ejercicio: series a la izquierda, vista del cliente a la derecha ──
export function ModalEjercicio({ bloque, ex, rm, clienteRm, onCambiar, onQuitar, onCerrar, onError }: {
  bloque: BloquePlan; ex: EjercicioPlan; rm?: { rm: number; fecha: string }; clienteRm: number | null
  onCambiar: (f: (x: EjercicioPlan) => void) => void; onQuitar: () => void; onCerrar: () => void; onError: (m: string) => void
}) {
  const [abiertas, setAbiertas] = useState<Set<number>>(new Set())
  const modo = modoBloque(bloque), porTiempo = modo !== 'series'
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar() }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [onCerrar])
  // Con el contador prendido cada serie se carga en segundos («30 seg») y el cliente la cuenta con el reloj.
  const conContador = ex.series.length > 0 && ex.series.every(r => segundosSerie(r.reps_obj) !== null)
  const mover = (ri: number, d: -1 | 1) => onCambiar(x => { const a = x.series, j = ri + d; if (j < 0 || j >= a.length) return; [a[ri], a[j]] = [a[j], a[ri]] })
  const linea = (s: EjercicioPlan['series'][number]) => [s.reps_obj ? etiquetaReps(s.reps_obj) : porTiempo ? 'Por tiempo' : '', s.kg_obj !== null ? `${formatoKg(Number(s.kg_obj))} kg` : '', s.rir_obj !== null ? `RIR ${s.rir_obj}` : '', s.rpe_obj !== null ? `RPE ${s.rpe_obj}` : ''].filter(Boolean).join(' · ')

  return <div className="fx-modal" role="dialog" aria-modal="true" aria-labelledby="fx-modal-t" onClick={e => { if (e.target === e.currentTarget) onCerrar() }}>
    <div className="fx-modal-caja">
      <header className="fx-modal-cab">
        <h3 id="fx-modal-t" className="fx-display">Bloque: {ex.nombre || `Ejercicio ${ex.ejercicio_id}`}</h3>
        <button type="button" className="fx-icono-boton" aria-label="Cerrar" onClick={onCerrar}>✕</button>
      </header>
      <div className="fx-modal-cuerpo">
        <div className="fx-modal-editor fit-form">
          <div className="fx-ej-cab">
            <span className="fx-tarjeta-mini">{ex.video_url ? <MiniaturaEjercicio url={ex.video_url} tipo={ex.video_tipo} nombre={ex.nombre} /> : <Inicial nombre={ex.nombre} />}</span>
            <div><b>{ex.nombre}</b>{clienteRm && !porTiempo && (rm ? <span className="fit-rm-chip" title={`Test del ${rm.fecha}`}>RM {rm.rm} kg</span> : <span className="fit-rm-chip fit-rm-chip-vacio">Sin test de RM</span>)}</div>
          </div>
          <label>Indicaciones para el cliente<textarea placeholder="Ej.: Bajá controlado, rodillas afuera" value={ex.notas_profe} onChange={e => onCambiar(x => { x.notas_profe = e.target.value })} /></label>

          {modo === 'intervalos' && <p className="fit-ayuda">Trabajo: {bloque.trabajo_seg} s · descanso: {bloque.pausa_seg || 0} s · {bloque.rondas} rondas. Ajustá estos tiempos en el bloque. No hace falta cargar repeticiones ni kilos.</p>}
          {porTiempo ? <div className="fx-config-grilla">
            <label>{modo === 'intervalos' ? 'Reps (opcional)' : 'Reps'}<input maxLength={80} placeholder={modo === 'intervalos' ? 'Va por tiempo' : '10 o 10 por lado'} value={repsComunes(ex.series)} onChange={e => { const v = e.target.value; onCambiar(x => { x.series.forEach(r => { r.reps_obj = v }) }) }} /></label>
            <label>Kg (opcional)<input type="number" inputMode="decimal" step="any" min={0} value={ex.series[0]?.kg_obj ?? ''} onChange={e => onCambiar(x => { x.series.forEach(r => { r.kg_obj = e.target.value === '' ? null : Number(e.target.value) }) })} /></label>
          </div> : <>
            <label className="fx-contador"><input type="checkbox" checked={conContador} onChange={e => { const on = e.target.checked; onCambiar(x => { x.series.forEach(r => { r.reps_obj = on ? repsSegundos(segundosSerie(r.reps_obj) ?? (/^\d{1,4}$/.test(r.reps_obj.trim()) ? Number(r.reps_obj) : 30)) : '8-10' }) }) }} /> ⏱ Contador de tiempo: el cliente cuenta los segundos de cada serie en la app</label>
            <div className="fx-series-cab"><h4>Series <small>({ex.series.length})</small></h4>
              <button type="button" className="fx-boton fx-boton-lleno fx-chico" onClick={() => onCambiar(x => { x.series.push({ ...(x.series.at(-1) || serieVacia()), id: undefined }) })}>+ Añadir serie</button></div>
            <label className="fx-atajo">Atajo<input placeholder="4×8-10 @RIR2 y Enter" onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const series = seriesDesdeAtajo(e.currentTarget.value); if (series) { onCambiar(x => { x.series = series }); e.currentTarget.value = ''; onError('') } else onError('Usá un atajo como 4×8-10 @RIR2.') } }} /></label>
            <ol className="fx-series-editor">{ex.series.map((r, ri) => {
              const pct = r.pct_1rm ?? (rm && r.kg_obj ? pctDesdeKg(rm.rm, r.kg_obj) : null), z = zonaIntensidad(pct), abierta = abiertas.has(ri)
              return <li key={ri} className={z ? `fit-zona-borde fit-zona-${z.zona}` : ''}>
                <div className="fx-serie-fila1">
                  <span className="fx-serie-num">{ri + 1}</span>
                  {r.tipo !== 'efectiva' && <span className="fx-serie-tipo">{r.tipo}</span>}
                  <div className="fx-serie-acciones">
                    <button type="button" aria-label={`Subir serie ${ri + 1}`} disabled={ri === 0} onClick={() => mover(ri, -1)}>↑</button>
                    <button type="button" aria-label={`Bajar serie ${ri + 1}`} disabled={ri === ex.series.length - 1} onClick={() => mover(ri, 1)}>↓</button>
                    <button type="button" aria-label={`Duplicar serie ${ri + 1}`} onClick={() => onCambiar(x => { x.series.splice(ri + 1, 0, { ...x.series[ri], id: undefined }) })}>⧉</button>
                    <button type="button" className="fx-borrar" aria-label={`Quitar serie ${ri + 1}`} disabled={ex.series.length === 1} onClick={() => onCambiar(x => { x.series.splice(ri, 1) })}>🗑</button>
                    <button type="button" aria-label="Más campos" aria-expanded={abierta} onClick={() => setAbiertas(a => { const n = new Set(a); if (n.has(ri)) n.delete(ri); else n.add(ri); return n })}>⋯</button>
                  </div>
                </div>
                <div className="fx-serie-campos">
                  {conContador ? <label>SEGUNDOS<input type="number" inputMode="numeric" min={1} max={3600} value={segundosSerie(r.reps_obj) ?? ''} onChange={e => { const n = Number(e.target.value); if (n >= 1) onCambiar(x => { x.series[ri].reps_obj = repsSegundos(Math.min(3600, Math.round(n))) }) }} /></label>
                    : <label>REPS / TIEMPO<input maxLength={80} placeholder="8-10, 30 s o al fallo" value={r.reps_obj} onChange={e => onCambiar(x => { x.series[ri].reps_obj = e.target.value })} /></label>}
                  <label>PESO<input type="number" inputMode="decimal" step="any" min={0} placeholder="kg" value={r.kg_obj ?? ''} onChange={e => onCambiar(x => { x.series[ri].kg_obj = e.target.value === '' ? null : Number(e.target.value) })} /></label>
                  <label>RIR<input type="number" inputMode="numeric" min={0} max={10} value={r.rir_obj ?? ''} onChange={e => onCambiar(x => { x.series[ri].rir_obj = e.target.value === '' ? null : Number(e.target.value) })} /></label>
                </div>
                {abierta && <div className="fx-serie-campos">
                  <label>TIPO<select value={r.tipo} onChange={e => onCambiar(x => { x.series[ri].tipo = e.target.value as any })}>{TIPOS_SERIE.map(t => <option key={t} value={t}>{ETIQUETA_SERIE[t] ?? t}</option>)}</select></label>
                  <label>RPE<input type="number" inputMode="decimal" step="any" min={0} max={10} value={r.rpe_obj ?? ''} onChange={e => onCambiar(x => { x.series[ri].rpe_obj = e.target.value === '' ? null : Number(e.target.value) })} /></label>
                  <label>%1RM<input type="number" inputMode="decimal" step="any" min={0} value={r.pct_1rm ?? ''} onChange={e => onCambiar(x => { const v = e.target.value === '' ? null : Number(e.target.value); x.series[ri].pct_1rm = v
                    // Con RM conocido, poner el % completa los kg (el profe los puede retocar después).
                    if (v !== null && v > 0 && rm) x.series[ri].kg_obj = kgDesdePct(rm.rm, v) })} /></label>
                </div>}
                {z && <p className={`fit-zona-linea fit-zona-${z.zona}`}>{z.icono} {z.etiqueta} · {pct}% del RM{rm ? ` · ${r.kg_obj ?? kgDesdePct(rm.rm, pct!)} kg sobre un RM de ${rm.rm} kg` : ''}</p>}
              </li>
            })}</ol>
            <div className="fx-config-grilla">
              <label>Descanso entre series (s)<input type="number" min={0} max={3600} value={ex.descanso_seg} onChange={e => onCambiar(x => { x.descanso_seg = Number(e.target.value) })} /></label>
              <label>Al terminar el ejercicio (s)<input type="number" min={0} max={3600} placeholder={`${ex.descanso_seg || 0}`} value={ex.descanso_post_seg ?? ''} onChange={e => onCambiar(x => { x.descanso_post_seg = e.target.value === '' ? null : Number(e.target.value) })} /></label>
              <label>Tempo<input placeholder="3-1-1-0" value={ex.tempo} onChange={e => onCambiar(x => { x.tempo = e.target.value })} /></label>
              <label>Biserie / superserie<select value={ex.superserie_grupo || ''} onChange={e => onCambiar(x => { x.superserie_grupo = e.target.value })}>
                <option value="">No, va sola</option>{Array.from(new Set([...GRUPOS_SUPERSERIE, ...(ex.superserie_grupo ? [ex.superserie_grupo] : [])])).map(g => <option key={g} value={g}>Grupo {g}</option>)}</select></label>
            </div>
            <p className="fit-ayuda">Mismo grupo en ejercicios seguidos = se hacen sin pausa y se descansa al terminar la vuelta (🔗 en la tarjeta).</p>
          </>}
          <button type="button" className="fit-peligro" onClick={onQuitar}>Quitar ejercicio del bloque</button>
        </div>

        <aside className="fx-modal-vista" aria-label="Vista del cliente">
          <small className="fx-vista-eti">VISTA CLIENTE</small>
          <p className="fx-vista-ayuda">Así va a ver este ejercicio el cliente.</p>
          <h4 className="fx-display">{ex.nombre}</h4>
          <div className="fx-vista-tarjeta">
            <div className="fx-vista-cab">
              <span className="fx-tarjeta-mini">{ex.video_url ? <MiniaturaEjercicio url={ex.video_url} tipo={ex.video_tipo} nombre={ex.nombre} /> : <Inicial nombre={ex.nombre} />}</span>
              <div><b>{ex.nombre}</b><span className="fx-editando">Editando ahora</span></div>
            </div>
            {ex.series.map((s, i) => <p key={i} className="fx-vista-serie">{linea(s) || '—'}{!porTiempo && i < ex.series.length - 1 && ex.descanso_seg ? ` · ${mmss(ex.descanso_seg)} descanso` : ''}</p>)}
            {ex.notas_profe && <p className="fx-vista-nota">📝 {ex.notas_profe}</p>}
          </div>
        </aside>
      </div>
      <footer className="fx-modal-pie"><button type="button" className="fx-boton fx-boton-lleno" onClick={onCerrar}>Listo</button></footer>
    </div>
  </div>
}
