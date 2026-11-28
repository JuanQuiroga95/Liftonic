'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { BloquePlan, PlanSesion, SesionFitPlan } from '@/lib/fitness/sesiones'
import { ETIQUETA_BLOQUE, PREPARACION_SEG, duracionBloqueSeg, mmss, modoBloque, valoresPorTipo } from '@/lib/fitness/bloques'
import type { Ejercicio } from './BibliotecaPanel'
import { fitApi, mensajeError } from './api'
import type { Cliente } from './ClientesPanel'
import SesionVista from './SesionVista'
import SelectorDias from './SelectorDias'
import { ultimosPorEjercicio } from '@/lib/fitness/testsRm'
import { BibliotecaLateral, ColumnaBloque, ModalEjercicio, ejercicioNuevo } from './ConstructorRutina'
import { repetidosDeLaSemana, type UsoReciente, type Variante } from '@/lib/fitness/variedad'
import { volumenPorMusculo, type GruposEjercicio } from '@/lib/fitness/mapaMuscular'
import MapaMuscular from './MapaMuscular'

const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const diaCorto = (f: string) => `${DIAS_CORTOS[new Date(`${f}T12:00:00`).getDay()]} ${f.slice(8)}/${f.slice(5, 7)}`

// ─── El constructor de una sesión ────────────────────────────────────────────
// Arriba la portada con el nombre y el objetivo; abajo cada bloque como una
// columna de tarjetas; al costado la biblioteca para arrastrar o sumar con «+».
// Tocar una tarjeta abre el modal con sus series y la vista del cliente. Las
// piezas están en ConstructorRutina.tsx; acá vive el estado y el guardado.

const bloqueVacio = (): BloquePlan => ({ tipo: 'fuerza', nombre: '', ...valoresPorTipo('fuerza'), notas: '', ejercicios: [] })
const planVacio = (): PlanSesion => ({ titulo: '', objetivo: '', duracion_plan_min: null, bloques: [bloqueVacio()] })
type Ref = { bi: number; ei: number }

export default function SesionConstructor({ inicial, fechaInicial, clientes, clienteId, copiar = false, onGuardar, onCancelar }: {
  inicial?: SesionFitPlan; fechaInicial: string; clientes: Cliente[]; clienteId?: number; copiar?: boolean; onGuardar: (mensaje?: string) => void; onCancelar: () => void
}) {
  const [plan, setPlan] = useState<PlanSesion>(() => inicial ? structuredClone(inicial) : planVacio())
  const [fecha, setFecha] = useState(inicial?.fecha || fechaInicial)
  const [hora, setHora] = useState(inicial?.hora?.slice(0,5) || '')
  const [ids, setIds] = useState<number[]>(inicial ? [inicial.cliente_id] : clienteId ? [clienteId] : [])
  const [dias, setDias] = useState<string[]>([fechaInicial])
  // Editar una sesión no toca las demás salvo que el profe lo pida.
  const [aplicarRutina, setAplicarRutina] = useState(false)
  // Al editar: otros días donde pegar una copia independiente de esta sesión.
  const [copias, setCopias] = useState<string[]>([])
  const siguientes = inicial?.rutina_siguientes || 0
  // Una sesión nueva arranca con los ajustes abiertos: sin cliente elegido no se puede guardar.
  // Desde «Copiar sesión» se abren directo, con el minicalendario de copias.
  const [ajustes, setAjustes] = useState(copiar || (!inicial && !clienteId))
  const [activo, setActivo] = useState(0)
  const [abierto, setAbierto] = useState<Ref | null>(null)
  const clavesBloques = useRef(plan.bloques.map(() => crypto.randomUUID()))
  const importando = useRef(false)
  const [importacion, setImportacion] = useState(false)
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [nombrePlantilla, setNombrePlantilla] = useState('')
  // RM de cada ejercicio del cliente (último test de RM). Solo cuando la sesión es de UN cliente:
  // con varios, cada uno tiene su RM y el % se calcula sobre el de cada cual.
  const clienteRm = inicial ? inicial.cliente_id : ids.length === 1 ? ids[0] : null
  const [rms, setRms] = useState<Map<number, { rm: number; fecha: string }>>(new Map())
  useEffect(() => {
    if (!clienteRm) { setRms(new Map()); return }
    let vigente = true
    fitApi(`tests-rm?cliente_id=${clienteRm}`).then(d => { if (vigente) setRms(new Map(ultimosPorEjercicio(d.tests).map(r => [r.ejercicio_id, { rm: r.ultimo.rm_estimado!, fecha: r.ultimo.realizado_el! }]))) }).catch(() => { if (vigente) setRms(new Map()) })
    return () => { vigente = false }
  }, [clienteRm])
  // Lo que el cliente ya hizo los 7 días antes de esta sesión, para avisar si
  // se repite y ofrecer variantes. Igual que el RM: solo con UN cliente.
  const fechaRef = inicial ? fecha : [...dias].sort()[0]
  const [recientes, setRecientes] = useState<UsoReciente[]>([])
  useEffect(() => {
    if (!clienteRm || !fechaRef) { setRecientes([]); return }
    let vigente = true
    fitApi(`sesiones/recientes?cliente_id=${clienteRm}&fecha=${fechaRef}${inicial ? `&excluir=${inicial.id}` : ''}`)
      .then(d => { if (vigente) setRecientes(d.recientes || []) }).catch(() => { if (vigente) setRecientes([]) })
    return () => { vigente = false }
  }, [clienteRm, fechaRef, inicial])
  const cambiar = (f: (p: PlanSesion) => void) => setPlan(p => { const copia = structuredClone(p); f(copia); return copia })
  // El grupo de cada ejercicio, de la biblioteca que ya carga el costado (no se pide dos veces).
  const [grupos, setGrupos] = useState<Map<number, GruposEjercicio>>(new Map())
  const conocerEjercicios = useCallback((es: Ejercicio[]) => setGrupos(new Map(es.map(e => [Number(e.id), { principal: e.grupo_muscular_principal || null, secundarios: e.grupos_secundarios || [] }]))), [])
  // Tocar un músculo del mapa filtra la biblioteca por ese músculo.
  const [musculo, setMusculo] = useState('')
  const elegirMusculo = (m: string) => {
    const nuevo = musculo === m ? '' : m
    setMusculo(nuevo)
    if (nuevo) document.getElementById('biblioteca-rutina')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  // Sumar un ejercicio a un bloque. Circuito por tiempo: una ronda por ejercicio, así que sumar uno suma una ronda.
  const agregar = (bi: number, e: Pick<Ejercicio, 'id' | 'nombre' | 'video_url' | 'video_tipo'>) => cambiar(p => {
    const bl = p.bloques[bi]
    if (!bl) return
    if (bl.tipo === 'circuito' && modoBloque(bl) === 'intervalos' && bl.rondas === bl.ejercicios.length) bl.rondas++
    bl.ejercicios.push(ejercicioNuevo(bl, e))
  })
  // Arrastrar una tarjeta a otro bloque la pasa al final de ese bloque.
  const mover = (desde: Ref, hacia: number, posicion?: number) => cambiar(p => {
    const origen = p.bloques[desde.bi], destino = p.bloques[hacia]
    if (!origen || !destino || !origen.ejercicios[desde.ei]) return
    const [ex] = origen.ejercicios.splice(desde.ei, 1)
    destino.ejercicios.splice(posicion ?? destino.ejercicios.length, 0, ex)
  })
  // Cambiar un repetido por una variante: conserva las series, descansos y notas.
  const reemplazar = (id: number, v: Variante) => cambiar(p => {
    for (const b of p.bloques) for (const e of b.ejercicios) if (Number(e.ejercicio_id) === id) {
      e.ejercicio_id = v.id; e.nombre = v.nombre; e.video_url = v.video_url; e.video_tipo = v.video_tipo
    }
  })
  const cerrarModal = useCallback(() => setAbierto(null), [])

  async function guardar(e: React.FormEvent) {
    e.preventDefault(); if (importando.current) return; setOcupado(true); setError('')
    try {
      if (!plan.titulo.trim()) throw new Error('Ponele un nombre a la sesión.')
      if (inicial && copiar) {
        // Copiar nunca toca la original: así se puede copiar una sesión que el cliente ya hizo
        // (o ya empezó). Las copias salen con lo que se ve en pantalla y quedan sueltas.
        const destinos = Array.from(new Set(copias))
        if (!destinos.length) throw new Error('Tocá en el minicalendario al menos un día donde pegarla.')
        await fitApi('sesiones', 'POST', { cliente_ids: [inicial.cliente_id], fecha: destinos[0], hora: hora || null, plan, fechas: destinos, sueltas: true })
        onGuardar(`Copiada en ${destinos.length} ${destinos.length === 1 ? 'día' : 'días'}. Cada copia se edita por separado.`)
      } else if (inicial) {
        const r = await fitApi('sesiones', 'PUT', { id: inicial.id, version: inicial.version, cliente_id: inicial.cliente_id, fecha, hora: hora || null, plan, aplicar_rutina: siguientes > 0 && aplicarRutina })
        const destinos = copias.filter(x => x !== fecha)
        if (destinos.length) await fitApi('sesiones/copiar', 'POST', { ids: [inicial.id], fecha_origen: fecha, fecha_destino: destinos[0], fechas_destino: destinos })
        const copiadas = destinos.length ? ` y copiada en ${destinos.length} ${destinos.length === 1 ? 'día' : 'días'} (cada copia se edita por separado)` : ''
        onGuardar((r.actualizadas > 1 ? `Cambios guardados en ${r.actualizadas} sesiones de la rutina` : 'Cambios guardados') + copiadas + '.')
      } else {
        if (!ids.length) { setAjustes(true); throw new Error('Elegí al menos un cliente en los ajustes.') }
        if (!dias.length) { setAjustes(true); throw new Error('Elegí al menos un día para la rutina.') }
        const r = await fitApi('sesiones', 'POST', { cliente_ids: ids, fecha: dias[0], hora: hora || null, plan, fechas: dias })
        onGuardar(r.ids?.length > 1 ? `Se crearon ${r.ids.length} sesiones.` : 'Sesión creada.')
      }
    } catch (e) {
      setError(mensajeError(e))
    } finally { setOcupado(false) }
  }
  async function guardarPlantilla() {
    setOcupado(true)
    try { await fitApi('plantillas', 'POST', { nombre: nombrePlantilla, sesiones: [{ dia: 0, hora: hora || null, plan }] }); setNombrePlantilla(''); setError(''); setAviso('Plantilla guardada.') }
    catch (e) { setError(mensajeError(e)) } finally { setOcupado(false) }
  }
  function usarPlantilla(p: PlanSesion, nombre: string) {
    const conEjercicios = plan.bloques.some(b => b.ejercicios.length)
    if (conEjercicios && !confirm(`¿Reemplazar los bloques de esta sesión por los de «${nombre}»?`)) return
    clavesBloques.current = p.bloques.map(() => crypto.randomUUID())
    cambiar(x => { x.bloques = structuredClone(p.bloques); if (!x.titulo) x.titulo = p.titulo || nombre; if (!x.objetivo) x.objetivo = p.objetivo })
    setActivo(0); setAviso(`Se cargó «${nombre}». Ajustala a gusto.`)
  }

  function sumarAlActivo(e: Ejercicio) {
    if (!plan.bloques.length) {
      clavesBloques.current.push(crypto.randomUUID())
      cambiar(p => { const b = bloqueVacio(); b.ejercicios.push(ejercicioNuevo(b, e)); p.bloques.push(b) }); setActivo(0)
    } else agregar(Math.min(activo, plan.bloques.length - 1), e)
  }
  async function sumarImagen(ref: string, bi: number) {
    if (importando.current) return
    const clave = clavesBloques.current[bi]
    importando.current = true; setImportacion(true); setError('')
    try {
      const r = await fitApi('biblioteca-gif', 'POST', { ref })
      const d = await fitApi('ejercicios')
      conocerEjercicios(d.ejercicios as Ejercicio[])
      const e = (d.ejercicios as Ejercicio[]).find(e => Number(e.id) === Number(r.id))
      if (!e) throw new Error('No se pudo recuperar el ejercicio. Intentá nuevamente.')
      const destino = clavesBloques.current.indexOf(clave)
      if (clave && destino < 0) throw new Error('El bloque de destino ya no existe. Agregá el ejercicio a otro bloque.')
      if (!clave) {
        clavesBloques.current.push(crypto.randomUUID())
        cambiar(p => { const b = bloqueVacio(); b.ejercicios.push(ejercicioNuevo(b, e)); p.bloques.push(b) })
      } else agregar(destino, e)
      setAviso(`Se agregó ${e.nombre}.`)
    } catch (e) { setError(mensajeError(e)) }
    finally { importando.current = false; setImportacion(false) }
  }

  const repetidos = repetidosDeLaSemana(plan, recientes)
  const volumen = volumenPorMusculo(plan, grupos)
  const totalSeg = plan.bloques.reduce((t, b) => t + (duracionBloqueSeg(b) ?? 0), 0)
  const ejercicios = plan.bloques.reduce((n, b) => n + b.ejercicios.length, 0)
  const destino = plan.bloques[activo] ? `Bloque ${activo + 1} · ${ETIQUETA_BLOQUE[plan.bloques[activo].tipo]}` : 'un bloque nuevo'
  const modal = abierto && plan.bloques[abierto.bi]?.ejercicios[abierto.ei] ? { b: plan.bloques[abierto.bi], ex: plan.bloques[abierto.bi].ejercicios[abierto.ei] } : null

  // Enter en un campo (el buscador, una serie del modal) no guarda la sesión: se guarda con el botón.
  return <form className="fx-constructor" onSubmit={guardar} onKeyDown={e => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') e.preventDefault() }}>
    <div className="fx-constructor-main">
      <header className="fx-portada">
        <div className="fx-portada-luz" aria-hidden />
        <p className="fx-portada-eti">{inicial ? `${copiar ? 'Copiando' : 'Editando'} · ${inicial.cliente_nombre || 'cliente'}` : 'Nueva sesión'}</p>
        <input className="fx-portada-titulo fx-display" aria-label="Nombre de la sesión" maxLength={150} placeholder="Nombre de la sesión" value={plan.titulo} onChange={e => cambiar(p => { p.titulo = e.target.value })} />
        <i className="fx-subrayado" aria-hidden />
        <textarea className="fx-portada-desc" aria-label="Objetivo" rows={1} placeholder="Escribí el objetivo o una descripción para tu cliente…" value={plan.objetivo} onChange={e => cambiar(p => { p.objetivo = e.target.value })} />
        <label className="fit-form">Color en el calendario<input type="color" value={plan.color || '#ff7a1a'} onChange={e => cambiar(p => { p.color = e.target.value })} /></label>
        <div className="fx-portada-acciones">
          <button type="button" className="fx-pildora" aria-expanded={ajustes} onClick={() => setAjustes(!ajustes)}>⚙ {ajustes ? 'Cerrar ajustes' : 'Abrir ajustes'}</button>
          <button type="button" className="fx-pildora" aria-pressed={preview} onClick={() => setPreview(!preview)}>👁 {preview ? 'Volver a editar' : 'Vista del cliente'}</button>
          <span className="fx-portada-dato">{plan.bloques.length} {plan.bloques.length === 1 ? 'bloque' : 'bloques'} · {ejercicios} {ejercicios === 1 ? 'ejercicio' : 'ejercicios'}{totalSeg ? ` · ⏱ ${mmss(totalSeg + PREPARACION_SEG)}` : ''}</span>
        </div>
      </header>

      {ajustes && <fieldset className="fx-ajustes fit-form" disabled={ocupado}>
        <div className="fit-filters">{inicial && !copiar && <label>Día<input type="date" required value={fecha} onChange={e => setFecha(e.target.value)} /></label>}<label>Hora (opcional)<input type="time" value={hora} onChange={e => setHora(e.target.value)} /></label><label>Minutos previstos<input placeholder="Ej.: 60" type="number" min={1} max={720} value={plan.duracion_plan_min ?? ''} onChange={e => cambiar(p => { p.duracion_plan_min = e.target.value ? Number(e.target.value) : null })} /></label></div>
        {!inicial && <><fieldset><legend>Clientes · Se crea una copia independiente para cada uno</legend><div className="fit-checks">{clientes.filter(c => c.activo).map(c => <label key={c.id}><input type="checkbox" checked={ids.includes(c.id)} onChange={e => setIds(e.target.checked ? [...ids, c.id] : ids.filter(id => id !== c.id))} />{c.nombre}</label>)}</div></fieldset>
          <SelectorDias dias={dias} onCambiar={setDias} /></>}
        {inicial && <SelectorDias dias={copias} onCambiar={setCopias} titulo={copiar ? 'Pegar en estos días · tocá todos los que quieras' : 'Copiar también a estos días · tocá todos los que quieras'} vacio="Opcional: tocá días para pegar una copia de esta sesión. Cada copia es independiente." />}
        {siguientes > 0 && !copiar && <label className="fit-toggle"><input type="checkbox" checked={aplicarRutina} onChange={e => setAplicarRutina(e.target.checked)} /> Aplicar estos cambios también a las {siguientes} sesiones siguientes de esta rutina (cada una conserva su día)</label>}
      </fieldset>}

      {error && <p className="fit-error" role="alert">{error}</p>}
      {aviso && <p className="fit-done" role="status">{aviso}</p>}
      {importacion && <p role="status">Agregando ejercicio con imágenes…</p>}
      {repetidos.length > 0 && <div role="status" style={{ border: '1px solid rgba(245,158,11,.45)', background: 'rgba(245,158,11,.1)', borderRadius: 12, padding: '10px 14px', margin: '10px 0', fontSize: 13 }}>
        <p style={{ margin: '0 0 6px', color: '#fbbf24', fontWeight: 700 }}>🔁 {repetidos.length === 1 ? 'Este ejercicio ya lo hizo' : `${repetidos.length} ejercicios ya los hizo`} la semana pasada. ¿Le metés una variante?</p>
        {repetidos.map(r => <div key={r.ejercicio_id} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', margin: '4px 0' }}>
          <span><b>{r.nombre}</b> <span style={{ opacity: .7 }}>· {diaCorto(r.fecha)}</span></span>
          {r.variantes.length > 0 && <span style={{ opacity: .7 }}>→</span>}
          {r.variantes.map(v => <button key={v.id} type="button" className="fx-pildora" title={`Cambiar ${r.nombre} por ${v.nombre} (mantiene series y descansos)`} onClick={() => reemplazar(r.ejercicio_id, v)}>{v.nombre}</button>)}
        </div>)}
      </div>}

      {preview ? <SesionVista plan={plan} /> : <div className="fx-columnas">
        {plan.bloques.map((b, bi) => <ColumnaBloque key={bi} bloque={b} indice={bi} activa={activo === bi} onActivar={() => setActivo(bi)}
          setB={f => cambiar(p => f(p.bloques[bi]))}
          onQuitar={() => { clavesBloques.current.splice(bi, 1); cambiar(p => { p.bloques.splice(bi, 1) }); setActivo(a => Math.max(0, Math.min(a, plan.bloques.length - 2))) }}
          onAbrir={ei => setAbierto({ bi, ei })}
          onSoltar={e => agregar(bi, e)}
          onSoltarImagen={ref => void sumarImagen(ref, bi)}
          onMover={(desde, posicion) => mover(desde, bi, posicion)}
          bloques={plan.bloques} onTrasladar={(ei, destino) => mover({ bi, ei }, destino)}
          onBiblioteca={() => { setActivo(bi); document.getElementById('biblioteca-rutina')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); document.querySelector<HTMLInputElement>('#biblioteca-rutina input')?.focus({ preventScroll: true }) }} />)}
        <button type="button" className="fx-columna-nueva" onClick={() => { clavesBloques.current.push(crypto.randomUUID()); cambiar(p => { p.bloques.push(bloqueVacio()) }); setActivo(plan.bloques.length) }}><span aria-hidden>+</span>Bloque</button>
      </div>}

      {!preview && <section className="fx-carga-musculos" aria-labelledby="carga-musculos-titulo">
        <header>
          <h3 id="carga-musculos-titulo">Carga por músculo</h3>
          <p>Series de trabajo de esta sesión al músculo principal. Tocá un músculo para ver sus ejercicios.</p>
        </header>
        <MapaMuscular volumen={volumen} seleccion={musculo || null} onMusculo={elegirMusculo} />
      </section>}

      <div className="fx-constructor-pie">
        <button className="fx-boton fx-boton-lleno" disabled={ocupado || importacion}>{ocupado ? 'Guardando…' : copiar && inicial ? 'Pegar copias' : 'Guardar sesión'}</button>
        <button type="button" className="fx-boton fx-boton-oscuro" onClick={onCancelar}>Cancelar</button>
        <div className="fx-plantilla-guardar">
          <input aria-label="Nombre de la plantilla" value={nombrePlantilla} onChange={e => setNombrePlantilla(e.target.value)} placeholder="Guardar como plantilla…" />
          <button type="button" className="fx-pildora" disabled={!nombrePlantilla || ocupado || importacion} onClick={() => void guardarPlantilla()}>Guardar plantilla</button>
        </div>
      </div>
    </div>

    <BibliotecaLateral destino={destino} ocupado={importacion || ocupado} onImagen={ref => void sumarImagen(ref, activo)} onPlantilla={usarPlantilla} onAgregar={sumarAlActivo}
      grupo={musculo} onGrupo={setMusculo} onEjercicios={conocerEjercicios} />

    {modal && abierto && <ModalEjercicio bloque={modal.b} ex={modal.ex} rm={rms.get(modal.ex.ejercicio_id)} clienteRm={clienteRm} onError={setError}
      onCambiar={f => cambiar(p => f(p.bloques[abierto.bi].ejercicios[abierto.ei]))}
      onQuitar={() => { cambiar(p => { p.bloques[abierto.bi].ejercicios.splice(abierto.ei, 1) }); setAbierto(null) }}
      onCerrar={cerrarModal} />}
  </form>
}
