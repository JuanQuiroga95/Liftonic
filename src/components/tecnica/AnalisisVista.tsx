'use client'

// ─── Pantalla de resultados: video + capas a la izquierda, telemetría a la derecha ─
// Con video, el reloj es el propio <video>; sin video (análisis guardado), un
// reloj interno reproduce el esqueleto sobre una grilla. Todo lo de la derecha
// se recalcula para el cuadro actual.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Analisis } from '@/lib/fit/tecnica/analisis'
import { CONSEJO_LIMPIO, repEnCuadro } from '@/lib/fit/tecnica/analisis'
import { zonaFatiga } from '@/lib/fit/tecnica/velocidad'
import type { ResultadoRep } from '@/lib/fit/tecnica/tipos'
import { dibujar, paletaDe, type Capas, type Paleta } from './dibujo'
import s from './Tecnica.module.css'

const VELOCIDADES = [0.25, 0.5, 1] as const
const NOMBRES_CAPAS: [keyof Capas, string][] = [['esqueleto', 'Esqueleto'], ['fantasma', 'Silueta Rep 1'], ['trayectoria', 'Trayectoria'], ['plomada', 'Plomada'], ['angulos', 'Ángulos']]
// Colores de los gráficos: salen del tema de cada app (variables --t-serie-*).
const SERIE = { actual: 'var(--t-serie-actual)', ref: 'var(--t-serie-ref)', otras: 'var(--t-serie-otras)' }

const n2 = (v: number | null | undefined) => v == null || !Number.isFinite(v) ? '—' : v.toFixed(2)
const s1 = (v: number) => `${v.toFixed(1)} s`

export default function AnalisisVista({ a, videoUrl, acciones }: { a: Analisis; videoUrl: string | null; acciones?: ReactNode }) {
  const total = a.serie.cuadros.length
  const fps = a.serie.fps
  const [f, setF] = useState(a.reps[0]?.inicio ?? 0)
  const [reproduciendo, setReproduciendo] = useState(false)
  const [velocidad, setVelocidad] = useState<number>(0.5)
  const [capas, setCapas] = useState<Capas>({ esqueleto: true, fantasma: true, trayectoria: true, plomada: true, angulos: false })
  const [tam, setTam] = useState({ w: 0, h: 0 })
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const marco = useRef<HTMLDivElement>(null)
  const reloj = useRef({ t: f / fps, ultimo: 0 })
  const paleta = useRef<Paleta | null>(null)

  // Tamaño del marco del video → tamaño del canvas.
  useEffect(() => {
    const el = marco.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setTam({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const cv = canvas.current
    if (!cv || !tam.w) return
    const dpr = window.devicePixelRatio || 1
    cv.width = Math.round(tam.w * dpr)
    cv.height = Math.round(tam.h * dpr)
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const escala = tam.w / a.serie.ancho
    ctx.setTransform(dpr * escala, 0, 0, dpr * escala, 0, 0)
    paleta.current ??= paletaDe(cv)
    dibujar(ctx, a, Math.min(total - 1, f), capas, escala, !videoUrl, paleta.current)
  }, [a, f, capas, tam, videoUrl, total])

  const irA = useCallback((cuadro: number) => {
    const k = Math.max(0, Math.min(total - 1, Math.round(cuadro)))
    setF(k)
    reloj.current.t = k / fps
    if (video.current) video.current.currentTime = (k + 0.5) / fps
  }, [total, fps])

  // Reproducción.
  useEffect(() => {
    if (!reproduciendo) { video.current?.pause(); return }
    let id = 0
    const v = video.current
    if (v) { v.playbackRate = velocidad; v.play().catch(() => setReproduciendo(false)) }
    reloj.current.ultimo = performance.now()
    const tick = (ahora: number) => {
      let k: number
      if (v) k = Math.floor(v.currentTime * fps)
      else {
        reloj.current.t += (ahora - reloj.current.ultimo) / 1000 * velocidad
        reloj.current.ultimo = ahora
        k = Math.floor(reloj.current.t * fps)
      }
      if (k >= total - 1) { setF(total - 1); setReproduciendo(false); return }
      setF(k)
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [reproduciendo, velocidad, fps, total])

  const alternar = useCallback(() => {
    if (!reproduciendo && f >= total - 1) irA(0)
    setReproduciendo(r => !r)
  }, [reproduciendo, f, total, irA])

  useEffect(() => {
    const teclas = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest?.('input, select, textarea, [contenteditable]')) return
      if (e.key === ' ') { e.preventDefault(); alternar() }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault(); setReproduciendo(false); irA(f + (e.key === 'ArrowRight' ? 1 : -1))
      }
    }
    window.addEventListener('keydown', teclas)
    return () => window.removeEventListener('keydown', teclas)
  }, [alternar, irA, f])

  const actual = repEnCuadro(a.reps, f)
  const ref = a.reps[a.resumen.referencia]
  const def = a.def

  return <div className={s.vista}>
    <div className={s.izquierda}>
      <div ref={marco} className={s.marco} style={{ aspectRatio: `${a.serie.ancho} / ${a.serie.alto}`, '--proporcion': a.serie.ancho / a.serie.alto } as CSSProperties}>
        {videoUrl && <video ref={video} src={videoUrl} muted playsInline preload="auto" onLoadedData={() => irA(f)} />}
        <canvas ref={canvas} aria-label={`Esqueleto y capas del análisis, cuadro ${f + 1} de ${total}`} role="img" />
        {!videoUrl && <span className={s.sello}>Modo esqueleto · sin video</span>}
      </div>
      <div className={s.controles}>
        <button type="button" className={s.play} onClick={alternar} aria-label={reproduciendo ? 'Pausar' : 'Reproducir'}>{reproduciendo ? 'Ⅱ' : '▶'}</button>
        <div className={s.linea}>
          <input type="range" min={0} max={total - 1} value={f} aria-label="Línea de tiempo"
            onChange={e => { setReproduciendo(false); irA(Number(e.target.value)) }} />
          {a.reps.map(r => <span key={r.n} className={s.marca} style={{ left: `${r.inicio / Math.max(1, total - 1) * 100}%` }} aria-hidden="true">{r.n}</span>)}
        </div>
        <span className={s.tiempo}>{(f / fps).toFixed(2)} s</span>
        <div className={s.grupo} role="group" aria-label="Velocidad de reproducción">
          {VELOCIDADES.map(v => <button key={v} type="button" aria-pressed={velocidad === v} onClick={() => setVelocidad(v)}>{v}x</button>)}
        </div>
      </div>
      <div className={s.capas} role="group" aria-label="Capas visibles">
        {NOMBRES_CAPAS.map(([k, nombre]) => <button key={k} type="button" aria-pressed={capas[k]} onClick={() => setCapas(c => ({ ...c, [k]: !c[k] }))}>{nombre}</button>)}
        <span className={s.atajos}>Espacio: reproducir · ← →: cuadro a cuadro</span>
      </div>
    </div>

    <aside className={s.panel} aria-label="Telemetría">
      <header className={s.cabecera}>
        <div>
          <h2>{def.nombre.toUpperCase()}</h2>
          <p>Vista lateral · {a.reps.length ? `Rep ${actual?.n ?? 1} de ${a.reps.length}` : 'sin repeticiones detectadas'}</p>
        </div>
        <div className={s.puntaje}><strong>{actual ? actual.puntaje : '—'}</strong><span>/100</span></div>
      </header>

      {a.reps.length > 0 && <div className={s.reps} role="group" aria-label="Repeticiones">
        {a.reps.map(r => <button key={r.n} type="button" aria-pressed={actual?.n === r.n} data-futura={r.inicio > f}
          onClick={() => { setReproduciendo(false); irA(r.inicio) }}>
          <small>REP {r.n}</small><b>{r.inicio > f ? '–' : r.puntaje}</b>
        </button>)}
      </div>}

      <Grafico a={a} f={f} actual={actual} />
      <BloqueVelocidad a={a} f={f} actual={actual} referencia={ref} />
      <TablaVivo a={a} f={f} />
      {actual && <Checks rep={actual} f={f} />}
      <p className={s.consejo} data-limpio={(actual?.consejo ?? a.resumen.consejo) === CONSEJO_LIMPIO}>
        {actual?.consejo ?? a.resumen.consejo}
      </p>
      <p className={s.nota}>Las medidas salen de un video 2D: dependen de grabar de perfil a 90° y sirven sobre todo para comparar repeticiones y sesiones entre sí, no como valor absoluto de laboratorio.</p>
      {acciones}
    </aside>
  </div>
}

// ─── Gráfico de la señal por repetición ─────────────────────────────────────

function valorGrafico(a: Analisis, i: number) {
  const g = a.alt[a.def.guia][i]
  return a.def.plomada === 'hombro' ? g - a.alt.hombro[i] : g
}

function Grafico({ a, f, actual }: { a: Analisis; f: number; actual: ResultadoRep | null }) {
  const W = 300, H = 110, P = 8
  const curvas = useMemo(() => a.reps.map(r => {
    const base = valorGrafico(a, r.inicio)
    const largo = Math.max(1, r.fin - r.inicio)
    return Array.from({ length: largo + 1 }, (_, k) => ({ x: k / largo, y: (valorGrafico(a, r.inicio + k) - base) * 100 }))
  }), [a])
  if (!a.reps.length) return null
  const ys = curvas.flat().map(p => p.y)
  const min = Math.min(...ys), max = Math.max(...ys), rango = max - min || 1
  const X = (x: number) => P + x * (W - 2 * P)
  const Y = (y: number) => H - P - (y - min) / rango * (H - 2 * P)
  const linea = (pts: { x: number; y: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('')
  const ia = actual ? actual.n - 1 : 0
  const hasta = actual ? Math.min(f, actual.fin) - actual.inicio : 0
  const progreso = actual ? curvas[ia].slice(0, Math.max(1, hasta + 1)) : []
  const punto = progreso[progreso.length - 1]
  return <section className={s.bloque}>
    <header className={s.bloqueTitulo}><h3>{a.def.tituloGrafico}</h3>
      <span className={s.leyenda}><i style={{ background: SERIE.ref }} />Rep 1<i style={{ background: SERIE.actual }} />Actual<i style={{ background: SERIE.otras }} />Anteriores</span>
    </header>
    <svg viewBox={`0 0 ${W} ${H}`} className={s.svg} role="img" aria-label={`${a.def.tituloGrafico} por repetición, en centímetros respecto del inicio`}>
      <line x1={P} x2={W - P} y1={Y(0)} y2={Y(0)} style={{ stroke: 'var(--t-borde)' }} />
      {curvas.map((c, i) => i < ia && i > 0 && <path key={i} d={linea(c)} fill="none" style={{ stroke: SERIE.otras }} strokeWidth={1.5} opacity={0.6}><title>Rep {i + 1}</title></path>)}
      {ia > 0 && <path d={linea(curvas[0])} fill="none" style={{ stroke: SERIE.ref }} strokeWidth={2} strokeDasharray="4 3"><title>Rep 1</title></path>}
      {progreso.length > 1 && <path d={linea(progreso)} fill="none" style={{ stroke: SERIE.actual }} strokeWidth={2}><title>Rep {ia + 1}</title></path>}
      {punto && <circle cx={X(punto.x)} cy={Y(punto.y)} r={4.5} style={{ fill: SERIE.actual, stroke: 'var(--t-panel)' }} strokeWidth={2} />}
    </svg>
    <p className={s.eje}>De {Math.round(min)} a {Math.round(max)} cm respecto del inicio de cada repetición</p>
  </section>
}

// ─── Velocidad y fatiga ─────────────────────────────────────────────────────

function BloqueVelocidad({ a, f, actual, referencia }: { a: Analisis; f: number; actual: ResultadoRep | null; referencia: ResultadoRep | undefined }) {
  const v = a.vel[f] ?? 0
  const enAire = !!actual?.vuelo && f >= actual.vuelo[0] && f <= actual.vuelo[1]
  const sujeto = a.def.nombreBarra
  const fase = enAire ? { texto: 'En el aire', tono: 'sube' } : v > 0.05 ? { texto: `${sujeto} subiendo`, tono: 'sube' } : v < -0.05 ? { texto: `${sujeto} bajando`, tono: 'baja' } : { texto: `${sujeto} quieta`, tono: 'quieta' }
  const W = 140, H = 34
  const desde = actual?.inicio ?? Math.max(0, f - 30)
  const ventana = Math.max(1, actual ? actual.fin - actual.inicio : 30)
  const tramo = a.vel.slice(desde, Math.max(desde + 1, f + 1))
  const tope = Math.max(0.3, ...a.vel.map(Math.abs))
  const spark = tramo.map((x, i) => `${(i / ventana * W).toFixed(1)},${(H / 2 - x / tope * (H / 2 - 2)).toFixed(1)}`).join(' ')
  const salto = !!a.def.salto
  const perdida = actual?.perdidaPct ?? 0
  const zona = zonaFatiga(perdida)
  const datos = (r: ResultadoRep) => salto ? <>
    <Dato n="Altura" v={`${((r.salto?.altura ?? 0) * 100).toFixed(1)} cm`} />
    <Dato n="Tiempo de vuelo" v={s1(r.salto?.vuelo ?? 0)} />
    <Dato n="Vel. de despegue" v={`${n2(r.velPico)} m/s`} />
  </> : <>
    <Dato n="Vel. pico" v={`${n2(r.velPico)} m/s`} />
    <Dato n="Vel. media propulsiva" v={`${n2(r.velPropulsiva)} m/s`} />
    <Dato n="Tiempo de empuje" v={s1(r.tConcentrica)} />
  </>
  return <section className={s.bloque}>
    <div className={s.vbt}>
      <div><strong className={s.grande}>{Math.abs(v).toFixed(2)}</strong><span className={s.unidad}>m/s</span></div>
      <div className={s.fase} data-tono={fase.tono}>
        <span>{fase.texto}</span>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
          <line x1={0} x2={W} y1={H / 2} y2={H / 2} style={{ stroke: 'var(--t-borde)' }} />
          <polyline points={spark} fill="none" style={{ stroke: 'var(--t-canvas-barra)' }} strokeWidth={2} strokeLinejoin="round" />
        </svg>
      </div>
    </div>
    {referencia && actual && <div className={s.comparar}>
      <div><h4>Rep {referencia.n} · Referencia</h4>{datos(referencia)}</div>
      <div>
        <h4>Rep {actual.n} · Actual {perdida > 0 && <em className={s.perdida} data-nivel={zona.nivel}>−{Math.round(perdida)}%</em>}</h4>
        {datos(actual)}
        <p className={s.zona} data-nivel={zona.nivel}>{zona.nombre} · {salto ? 'pérdida de altura' : 'pérdida de velocidad media'} {perdida.toFixed(0)}%</p>
      </div>
    </div>}
  </section>
}

const Dato = ({ n, v }: { n: string; v: string }) => <p className={s.dato}><span>{n}</span><b>{v}</b></p>

// ─── Tabla en vivo ──────────────────────────────────────────────────────────

function TablaVivo({ a, f }: { a: Analisis; f: number }) {
  const m = a.metricas[f], c = a.serie.cuadros[f]
  if (!m || !c) return null
  return <section className={s.bloque}>
    <header className={s.bloqueTitulo}><h3>En vivo</h3><span className={s.vivo}>● cuadro {f + 1}</span></header>
    <ul className={s.tabla}>{a.def.live.map(fila => {
      const v = fila.valor(m, c, a.ppm)
      const mal = !!fila.rango && (v < fila.rango[0] || v > fila.rango[1])
      return <li key={fila.nombre} data-mal={mal}>
        {fila.n != null ? <i data-mal={mal}>{fila.n}</i> : <i data-aux="true">·</i>}
        <span>{fila.nombre}</span>
        <b>{Math.round(v)}{fila.unidad === '°' ? '°' : ' cm'}</b>
      </li>
    })}</ul>
  </section>
}

// ─── Controles de técnica ───────────────────────────────────────────────────

function Checks({ rep, f }: { rep: ResultadoRep; f: number }) {
  const evaluado = f >= rep.fin
  return <section className={s.bloque}>
    <header className={s.bloqueTitulo}><h3>Checks Rep {rep.n}</h3><span className={s.vivo} data-evaluado={evaluado}>{evaluado ? 'evaluado' : '● en vivo'}</span></header>
    <ul className={s.checks}>{rep.checks.map(c => {
      const espera = f < c.desde
      return <li key={c.id} data-estado={espera ? 'espera' : c.estado}>
        <span>{c.nombre}</span>
        <b>{espera ? 'esperando' : c.estado === 'ok' ? `✓ ${c.valor}` : `⚠ ${c.valor}`}</b>
      </li>
    })}</ul>
  </section>
}
