'use client'

// ─── Técnica: grabarse, ver la devolución y guardar el progreso ─────────────
// La usan el alumno (sobre sí mismo) y el profe (desde la ficha del cliente).
// El video se analiza en el dispositivo y nunca se sube: se guardan los
// números y el esqueleto, que el historial vuelve a reproducir sin video.

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type MouseEvent } from 'react'
import { apiTecnica, mensajeError, type IdAlumno } from './api'
import { analizar, type Analisis } from '@/lib/fit/tecnica/analisis'
import { construirSerie, coberturaDeteccion } from '@/lib/fit/tecnica/serie'
import { pxPorMetroPorEstatura, pxPorMetroPorReferencia, DIAMETRO_DISCO_M } from '@/lib/fit/tecnica/calibracion'
import { EJERCICIOS, LISTA_EJERCICIOS } from '@/lib/fit/tecnica/ejercicios'
import { armarGuardado, nombreEjercicio, serieDesdeTelemetria, type Telemetria } from '@/lib/fit/tecnica/guardado'
import type { EjercicioId, Punto, Serie } from '@/lib/fit/tecnica/tipos'
import { extraerPoses, modeloSugerido, type Modelo, type Progreso } from './extractor'
import AnalisisVista from './AnalisisVista'
import s from './Tecnica.module.css'
import './tema.css'

interface Item {
  id: number; ejercicio: EjercicioId; grabado_at: string; carga_kg: number | null; estatura_cm: number | null
  total_reps: number; puntaje: number | null; vel_media: number | null; perdida_vel_pct: number | null
  altura_salto_cm: number | null; indicacion: string
}

const MAX_SEGUNDOS = 30
type Etapa = 'form' | 'procesando' | 'calibrar' | 'resultado'

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: '2-digit' })

export default function TecnicaPanel({ alumnoId }: { alumnoId?: IdAlumno }) {
  const [ejercicio, setEjercicio] = useState<EjercicioId>('sentadilla')
  const [estatura, setEstatura] = useState('')
  const [carga, setCarga] = useState('')
  const [calibracion, setCalibracion] = useState<'estatura' | 'referencia'>('estatura')
  // El panel se carga solo en el navegador (ssr: false), así que ya hay window.
  const [modelo, setModelo] = useState<Modelo>(() => modeloSugerido())
  const [etapa, setEtapa] = useState<Etapa>('form')
  const [progreso, setProgreso] = useState<Progreso | null>(null)
  const [error, setError] = useState('')
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [serie, setSerie] = useState<Serie | null>(null)
  const [duracionMs, setDuracionMs] = useState(0)
  const [resultado, setResultado] = useState<Analisis | null>(null)
  const [guardado, setGuardado] = useState<'' | 'guardando' | 'ok'>('')
  const [historial, setHistorial] = useState<Item[] | null>(null)
  const [errorHistorial, setErrorHistorial] = useState('')
  const [abierto, setAbierto] = useState<{ a: Analisis; item: Item } | null>(null)
  const cancelado = useRef(false)
  const def = EJERCICIOS[ejercicio]

  // El video vive solo en memoria: se libera al cambiar de clip o salir.
  useEffect(() => () => { if (videoUrl) URL.revokeObjectURL(videoUrl) }, [videoUrl])

  const [recargas, setRecargas] = useState(0)
  const cargarHistorial = () => setRecargas(n => n + 1)
  useEffect(() => {
    let vigente = true
    apiTecnica.listar<Item>(alumnoId).then(d => {
      if (!vigente) return
      setHistorial(d.analisis)
      setErrorHistorial('')
      const conEstatura = d.analisis.find(x => x.estatura_cm)
      setEstatura(e => e || (conEstatura?.estatura_cm ? String(Math.round(Number(conEstatura.estatura_cm))) : ''))
    }).catch(e => { if (vigente) { setErrorHistorial(mensajeError(e)); setHistorial([]) } })
    return () => { vigente = false }
  }, [alumnoId, recargas])

  function reiniciar() {
    cancelado.current = true
    setEtapa('form'); setProgreso(null); setResultado(null); setSerie(null); setGuardado('')
    setVideoUrl(null)
  }

  async function alElegirVideo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const estaturaM = Number(estatura) / 100
    if (calibracion === 'estatura' && !(estaturaM > 1 && estaturaM < 2.5)) { setError('Cargá la estatura en centímetros (por ejemplo, 175) para poder medir en metros.'); return }
    setError('')
    setResultado(null); setGuardado('')
    const url = URL.createObjectURL(file)
    setVideoUrl(url)
    setEtapa('procesando')
    cancelado.current = false
    try {
      const poses = await extraerPoses(url, {
        fps: def.salto ? 60 : 30, modelo, maxSegundos: MAX_SEGUNDOS,
        onProgreso: setProgreso, cancelado: () => cancelado.current,
      })
      if (coberturaDeteccion(poses) < 0.5) throw new Error('No se detectó bien a la persona en buena parte del video. Grabá de perfil, con el cuerpo entero en cuadro y buena luz.')
      const nueva = construirSerie(poses, def.corteHz)
      setSerie(nueva)
      setDuracionMs(poses.duracionMs)
      if (calibracion === 'referencia') { setEtapa('calibrar'); return }
      const ppm = pxPorMetroPorEstatura(nueva, estaturaM)
      if (!ppm) throw new Error('No se pudo calibrar con la estatura: revisá que se vean tobillo, rodilla, cadera y hombro.')
      setResultado(analizar(nueva, ejercicio, ppm))
      setEtapa('resultado')
    } catch (err) {
      if (cancelado.current) return
      setError(err instanceof Error && err.message !== 'cancelado' ? err.message : 'No se pudo analizar el video.')
      setEtapa('form')
      setVideoUrl(null)
    }
  }

  function calibrarConReferencia(a: Punto, b: Punto) {
    if (!serie) return
    const ppm = pxPorMetroPorReferencia(a, b, DIAMETRO_DISCO_M)
    if (!ppm) { setError('Los dos puntos están demasiado cerca: marcá los bordes del disco.'); return }
    setError('')
    setResultado(analizar(serie, ejercicio, ppm))
    setEtapa('resultado')
  }

  async function guardar() {
    if (!resultado) return
    setGuardado('guardando'); setError('')
    try {
      const est = Number(estatura), kg = Number(carga)
      await apiTecnica.guardar(armarGuardado(resultado, {
        duracionMs, calibracion,
        estaturaCm: est >= 100 && est <= 250 ? est : null,
        cargaKg: def.usaCarga && carga.trim() && kg >= 0 ? kg : null,
      }), alumnoId)
      setGuardado('ok')
      cargarHistorial()
    } catch (e) { setGuardado(''); setError(mensajeError(e)) }
  }

  async function abrir(item: Item) {
    setError('')
    try {
      const d = await apiTecnica.ver<Item & { telemetria: Telemetria; px_por_metro: number }>(item.id)
      const a = analizar(serieDesdeTelemetria(d.analisis.telemetria), d.analisis.ejercicio, Number(d.analisis.px_por_metro))
      setAbierto({ a, item })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) { setError(mensajeError(e)) }
  }

  async function borrar(item: Item) {
    if (!window.confirm(`¿Borrar el análisis de ${nombreEjercicio(item.ejercicio)} del ${fecha(item.grabado_at)}?`)) return
    try {
      await apiTecnica.borrar(item.id)
      setAbierto(null)
      cargarHistorial()
    } catch (e) { setError(mensajeError(e)) }
  }

  if (abierto) return <div className={s.tecnica} data-tecnica>
    <AnalisisVista key={abierto.item.id} a={abierto.a} videoUrl={null} acciones={<div className={s.acciones}>
      <button type="button" onClick={() => setAbierto(null)}>← Volver al historial</button>
      <button type="button" className={s.peligro} onClick={() => borrar(abierto.item)}>Borrar análisis</button>
      {error && <p role="alert" className={s.error}>{error}</p>}
    </div>} />
  </div>

  return <div className={s.tecnica} data-tecnica>
    {etapa === 'form' && <section className={s.alta}>
      <header>
        <h2>Analizar técnica</h2>
        <p>Grabá una serie de perfil y la app marca el esqueleto, cuenta las repeticiones, mide la velocidad y te dice qué corregir. El video no se sube: se analiza en este dispositivo y solo se guardan los números.</p>
      </header>
      <div className={s.formGrilla}>
        <label>Ejercicio
          <select value={ejercicio} onChange={e => setEjercicio(e.target.value as EjercicioId)}>
            {LISTA_EJERCICIOS.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </label>
        <label>Estatura (cm)
          <input inputMode="numeric" value={estatura} onChange={e => setEstatura(e.target.value.replace(/[^\d.]/g, ''))} placeholder="175" />
        </label>
        {def.usaCarga && <label>Carga de la serie (kg)
          <input inputMode="decimal" value={carga} onChange={e => setCarga(e.target.value.replace(/[^\d.,]/g, '').replace(',', '.'))} placeholder="Opcional" />
        </label>}
        <label>Medir distancias con
          <select value={calibracion} onChange={e => setCalibracion(e.target.value as 'estatura' | 'referencia')}>
            <option value="estatura">La estatura</option>
            <option value="referencia">El disco de 45 cm (más preciso)</option>
          </select>
        </label>
        <label>Precisión del análisis
          <select value={modelo} onChange={e => setModelo(e.target.value as Modelo)}>
            <option value="lite">Rápida (recomendada en celular)</option>
            <option value="full">Alta (más lenta)</option>
          </select>
        </label>
      </div>
      <div className={s.consejoGrabacion}>
        <strong>Cómo grabar</strong>
        <p>{def.grabacion} Buena luz, celular quieto (apoyado o en trípode) y entre 10 y 20 segundos. Se analizan los primeros {MAX_SEGUNDOS} s.</p>
      </div>
      <div className={s.acciones}>
        <label className={s.primario}>🎥 Grabar ahora<input type="file" accept="video/*" capture="environment" onChange={alElegirVideo} /></label>
        <label>📁 Elegir un video<input type="file" accept="video/*" onChange={alElegirVideo} /></label>
      </div>
      {error && <p role="alert" className={s.error}>{error}</p>}
    </section>}

    {etapa === 'procesando' && <section className={s.procesando} aria-live="polite">
      <h2>{progreso?.etapa === 'cuadros' ? 'Analizando fotogramas' : 'Preparando el análisis'}</h2>
      {progreso?.etapa === 'cuadros'
        ? <p className={s.contador}><b>{progreso.hecho}</b> de {progreso.total} fotogramas</p>
        : <p className={s.contador}>Descargando el detector (solo la primera vez)…</p>}
      <div className={s.barraProgreso} role="progressbar" aria-label="Avance del análisis" aria-valuemin={0} aria-valuemax={progreso?.total ?? 1} aria-valuenow={progreso?.hecho ?? 0}>
        {Array.from({ length: 24 }, (_, i) => <i key={i} data-lleno={progreso?.etapa === 'cuadros' && (i + 1) / 24 <= progreso.hecho / progreso.total} />)}
      </div>
      <button type="button" onClick={reiniciar}>Cancelar</button>
    </section>}

    {etapa === 'calibrar' && serie && videoUrl && <Calibrador serie={serie} videoUrl={videoUrl} onListo={calibrarConReferencia} onCancelar={reiniciar} error={error} />}

    {etapa === 'resultado' && resultado && <AnalisisVista a={resultado} videoUrl={videoUrl} acciones={<div className={s.acciones}>
      <button type="button" className={s.primario} disabled={guardado !== '' || !resultado.reps.length} onClick={guardar}>
        {guardado === 'ok' ? '✓ Guardado en el historial' : guardado === 'guardando' ? 'Guardando…' : 'Guardar en el historial'}
      </button>
      <button type="button" onClick={reiniciar}>Analizar otro video</button>
      {error && <p role="alert" className={s.error}>{error}</p>}
    </div>} />}

    {etapa === 'form' && <Historial items={historial} error={errorHistorial} onAbrir={abrir} />}
  </div>
}

// ─── Calibración con el disco ───────────────────────────────────────────────

function Calibrador({ serie, videoUrl, onListo, onCancelar, error }: { serie: Serie; videoUrl: string; onListo: (a: Punto, b: Punto) => void; onCancelar: () => void; error: string }) {
  const [puntos, setPuntos] = useState<Punto[]>([])
  function marcar(e: MouseEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const p = { x: (e.clientX - r.left) / r.width * serie.ancho, y: (e.clientY - r.top) / r.height * serie.alto }
    setPuntos(ps => ps.length >= 2 ? [p] : [...ps, p])
  }
  return <section className={s.calibrar}>
    <h2>Marcá el disco</h2>
    <p>Tocá un borde del disco y después el borde opuesto: el diámetro de un disco olímpico es de 45 cm.</p>
    <div className={s.marco} style={{ aspectRatio: `${serie.ancho} / ${serie.alto}`, '--proporcion': serie.ancho / serie.alto } as CSSProperties}>
      <video src={videoUrl} muted playsInline preload="auto" onLoadedData={e => { e.currentTarget.currentTime = Math.min(1, e.currentTarget.duration / 2) }} />
      <div className={s.capaClick} onClick={marcar}>
        <svg viewBox={`0 0 ${serie.ancho} ${serie.alto}`} preserveAspectRatio="none" aria-hidden="true">
          {puntos.length === 2 && <line x1={puntos[0].x} y1={puntos[0].y} x2={puntos[1].x} y2={puntos[1].y} style={{ stroke: 'var(--t-canvas-barra)' }} strokeWidth={serie.ancho / 200} />}
          {puntos.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={serie.ancho / 80} style={{ fill: 'var(--t-canvas-barra)' }} />)}
        </svg>
      </div>
    </div>
    <p className={s.nota}>{puntos.length === 0 ? 'Tocá el primer borde.' : puntos.length === 1 ? 'Ahora el borde opuesto.' : 'Listo: si la línea cruza el disco de lado a lado, usá esta medida.'}</p>
    <div className={s.acciones}>
      <button type="button" className={s.primario} disabled={puntos.length < 2} onClick={() => onListo(puntos[0], puntos[1])}>Usar esta medida</button>
      <button type="button" onClick={() => setPuntos([])}>Volver a marcar</button>
      <button type="button" onClick={onCancelar}>Cancelar</button>
    </div>
    {error && <p role="alert" className={s.error}>{error}</p>}
  </section>
}

// ─── Historial y evolución ──────────────────────────────────────────────────

function Historial({ items, error, onAbrir }: { items: Item[] | null; error: string; onAbrir: (i: Item) => void }) {
  const ejercicios = useMemo(() => [...new Set((items ?? []).map(i => i.ejercicio))], [items])
  const [filtro, setFiltro] = useState<EjercicioId | ''>('')
  const elegido = (filtro && ejercicios.includes(filtro) ? filtro : ejercicios[0]) || ''
  const delEjercicio = (items ?? []).filter(i => i.ejercicio === elegido).slice().reverse()
  const salto = !!EJERCICIOS[elegido as EjercicioId]?.salto
  if (items === null) return <p className={s.vacio}>Cargando historial…</p>
  return <section className={s.historial}>
    <header className={s.historialTitulo}>
      <h2>Historial y progreso</h2>
      {ejercicios.length > 1 && <select aria-label="Ejercicio del gráfico" value={elegido} onChange={e => setFiltro(e.target.value as EjercicioId)}>
        {ejercicios.map(id => <option key={id} value={id}>{nombreEjercicio(id)}</option>)}
      </select>}
    </header>
    {error && <p role="alert" className={s.error}>{error}</p>}
    {!items.length && !error && <p className={s.vacio}>Todavía no hay análisis guardados. Cuando guardes uno, acá vas a ver cómo evolucionan la técnica y la velocidad.</p>}
    {delEjercicio.length > 1 && <div className={s.evolucion}>
      <Evolucion titulo={`Puntaje técnico · ${nombreEjercicio(elegido)}`} unidad="/100" decimales={0}
        puntos={delEjercicio.map(i => ({ fecha: i.grabado_at, valor: i.puntaje }))} />
      <Evolucion titulo={salto ? 'Altura de salto' : 'Velocidad media'} unidad={salto ? ' cm' : ' m/s'} decimales={salto ? 1 : 2}
        puntos={delEjercicio.map(i => ({ fecha: i.grabado_at, valor: salto ? i.altura_salto_cm : i.vel_media, extra: i.carga_kg != null ? `${i.carga_kg} kg` : undefined }))} />
    </div>}
    {!!items.length && <div className={s.tablaScroll}><table className={s.tablaHist}>
      <thead><tr><th scope="col">Fecha</th><th scope="col">Ejercicio</th><th scope="col">Carga</th><th scope="col">Reps</th><th scope="col">Puntaje</th><th scope="col">Vel. media / salto</th><th scope="col">Pérdida</th><th scope="col"><span className={s.oculto}>Abrir</span></th></tr></thead>
      <tbody>{items.map(i => <tr key={i.id}>
        <td>{fecha(i.grabado_at)}</td>
        <td>{nombreEjercicio(i.ejercicio)}</td>
        <td>{i.carga_kg != null ? `${i.carga_kg} kg` : '—'}</td>
        <td>{i.total_reps}</td>
        <td>{i.puntaje ?? '—'}</td>
        <td>{i.altura_salto_cm != null ? `${i.altura_salto_cm} cm` : i.vel_media != null ? `${Number(i.vel_media).toFixed(2)} m/s` : '—'}</td>
        <td>{i.perdida_vel_pct != null ? `${Math.round(Number(i.perdida_vel_pct))}%` : '—'}</td>
        <td><button type="button" onClick={() => onAbrir(i)}>Ver</button></td>
      </tr>)}</tbody>
    </table></div>}
  </section>
}

function Evolucion({ titulo, unidad, puntos, decimales }: { titulo: string; unidad: string; decimales: number; puntos: { fecha: string; valor: number | null; extra?: string }[] }) {
  const [activo, setActivo] = useState<number | null>(null)
  const validos = puntos.filter(p => p.valor != null && Number.isFinite(Number(p.valor))).map(p => ({ ...p, valor: Number(p.valor) }))
  if (validos.length < 2) return null
  const W = 320, H = 120, PX = 12, PY = 16
  const vals = validos.map(p => p.valor)
  const min = Math.min(...vals), max = Math.max(...vals), rango = max - min || 1
  const X = (k: number) => PX + k / Math.max(1, validos.length - 1) * (W - 2 * PX)
  const Y = (v: number) => H - PY - (v - min) / rango * (H - 2 * PY)
  const d = validos.map((p, k) => `${k ? 'L' : 'M'}${X(k).toFixed(1)},${Y(p.valor).toFixed(1)}`).join('')
  const sel = validos[activo ?? validos.length - 1]
  const fmt = (v: number) => `${v.toFixed(decimales)}${unidad}`
  return <figure className={s.figura}>
    <figcaption>{titulo}</figcaption>
    <p className={s.figuraValor}><b>{fmt(sel.valor)}</b> · {fecha(sel.fecha)}{sel.extra ? ` · ${sel.extra}` : ''}</p>
    <svg viewBox={`0 0 ${W} ${H}`} className={s.svg} role="img" aria-label={`${titulo}: de ${fmt(vals[0])} a ${fmt(vals[vals.length - 1])}`}
      onMouseLeave={() => setActivo(null)}>
      <line x1={PX} x2={W - PX} y1={H - PY} y2={H - PY} style={{ stroke: 'var(--t-borde)' }} />
      <path d={d} fill="none" style={{ stroke: 'var(--t-serie-actual)' }} strokeWidth={2} strokeLinejoin="round" />
      {activo != null && <line x1={X(activo)} x2={X(activo)} y1={PY / 2} y2={H - PY} style={{ stroke: 'var(--t-suave)' }} strokeOpacity={0.5} />}
      {validos.map((p, k) => <g key={k} onMouseEnter={() => setActivo(k)} onFocus={() => setActivo(k)} onBlur={() => setActivo(null)} tabIndex={0}>
        <circle cx={X(k)} cy={Y(p.valor)} r={14} fill="transparent" />
        <circle cx={X(k)} cy={Y(p.valor)} r={activo === k ? 5 : 4} style={{ fill: 'var(--t-serie-actual)', stroke: 'var(--t-panel)' }} strokeWidth={2} />
        <title>{fecha(p.fecha)}: {fmt(p.valor)}</title>
      </g>)}
    </svg>
    <p className={s.eje}>{fecha(validos[0].fecha)} → {fecha(validos[validos.length - 1].fecha)} · mín. {fmt(min)} · máx. {fmt(max)}</p>
  </figure>
}
