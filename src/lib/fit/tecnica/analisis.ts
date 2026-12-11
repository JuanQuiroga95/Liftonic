// ─── Análisis completo de una serie ─────────────────────────────────────────
// Junta todo: métricas por cuadro, repeticiones, velocidad, controles de
// técnica, puntaje e indicación principal. Es determinístico: el modo
// repetición (sin video) vuelve a correrlo sobre el esqueleto guardado.

import { ARTICULACIONES, type Articulacion, type Check, type Cuadro, type EjercicioId, type ResultadoRep, type Serie } from './tipos.ts'
import { EJERCICIOS, type DefEjercicio, type MetricasCuadro } from './ejercicios.ts'
import { angulo, inclinacion, inclinacionConSigno, mediana, puntoMedio } from './geometria.ts'
import { derivar, pasabajos } from './suavizado.ts'
import { segmentarRepeticiones, segmentarSaltos } from './segmentacion.ts'
import { indiceReferencia, metricasVelocidad, perdidas, saltoPorVuelo } from './velocidad.ts'

const FACTOR: Record<Check['estado'], number> = { ok: 1, aviso: 0.6, alerta: 0.2 }

export interface ResumenAnalisis {
  totalReps: number
  puntaje: number | null
  /** Índice (0..) de la repetición de referencia para la pérdida de velocidad. */
  referencia: number
  velPicoRep1: number | null
  velPicoUltima: number | null
  velMedia: number | null
  perdidaUltima: number | null
  consejo: string
  /** Salto: mejor altura (m). */
  mejorSalto: number | null
}

export interface Analisis {
  def: DefEjercicio
  serie: Serie
  ppm: number
  adelante: 1 | -1
  plomadaX: number
  metricas: MetricasCuadro[]
  alt: Record<Articulacion, number[]>
  /** Altura de la barra (m) y su velocidad vertical (m/s, + hacia arriba). */
  hBarra: number[]
  vel: number[]
  /** Cuadros en los que el esqueleto se pinta como "zona crítica". */
  critico: boolean[]
  reps: ResultadoRep[]
  resumen: ResumenAnalisis
}

function haciaAdelante(serie: Serie, def: DefEjercicio): 1 | -1 {
  const dif = def.adelante === 'pies'
    ? mediana(serie.cuadros.map(c => c.pie.x - c.talon.x))
    : mediana(serie.cuadros.map(c => c.oreja.x - c.cadera.x))
  if (Math.abs(dif) > 1) return dif > 0 ? 1 : -1
  return mediana(serie.cuadros.map(c => c.oreja.x - c.cadera.x)) >= 0 ? 1 : -1
}

function metricasDe(c: Cuadro, barraX: number, plomadaX: number, adelante: number, ppm: number): MetricasCuadro {
  return {
    codo: angulo(c.hombro, c.codo, c.muneca),
    hombro: angulo(c.codo, c.hombro, c.cadera),
    cadera: angulo(c.hombro, c.cadera, c.rodilla),
    rodilla: angulo(c.cadera, c.rodilla, c.tobillo),
    tobillo: angulo(c.rodilla, c.tobillo, c.pie),
    torso: inclinacion(c.cadera, c.hombro),
    torsoSigno: inclinacionConSigno(c.cadera, c.hombro, adelante),
    antebrazo: inclinacion(c.codo, c.muneca),
    barraPlomadaCm: (barraX - plomadaX) * adelante / ppm * 100,
  }
}

function puntajeDe(checks: Check[]): number {
  const total = checks.reduce((s, c) => s + c.peso, 0)
  if (!total) return 100
  return Math.round(checks.reduce((s, c) => s + c.peso * FACTOR[c.estado], 0) / total * 100)
}

/** La indicación más importante: el control fallado que más puntaje resta. */
function consejoDe(listas: Check[][], porDefecto: string): string {
  const resta = new Map<string, { valor: number; consejo: string }>()
  for (const checks of listas) for (const c of checks) {
    if (c.estado === 'ok') continue
    const actual = resta.get(c.id) ?? { valor: 0, consejo: c.consejo }
    actual.valor += c.peso * (1 - FACTOR[c.estado])
    resta.set(c.id, actual)
  }
  let mejor: { valor: number; consejo: string } | null = null
  for (const r of resta.values()) if (!mejor || r.valor > mejor.valor) mejor = r
  return mejor?.consejo ?? porDefecto
}

export const CONSEJO_LIMPIO = 'Buena ejecución: mantené esta técnica en toda la serie.'
const dentro = (v: number, [a, b]: [number, number]) => v >= a && v <= b

export function analizar(serie: Serie, ejercicio: EjercicioId, ppm: number): Analisis {
  const def = EJERCICIOS[ejercicio]
  const { cuadros, fps, alto } = serie
  const adelante = haciaAdelante(serie, def)
  const plomadaX = def.plomada === 'mediopie'
    ? mediana(cuadros.map(c => puntoMedio(c.talon, c.pie).x))
    : mediana(cuadros.map(c => c.hombro.x))
  const metricas = cuadros.map(c => metricasDe(c, c[def.barra].x, plomadaX, adelante, ppm))
  const alt = {} as Record<Articulacion, number[]>
  for (const a of ARTICULACIONES) alt[a] = cuadros.map(c => (alto - c[a].y) / ppm)
  const hBarra = alt[def.barra]
  const vel = pasabajos(derivar(hBarra, fps), fps, def.corteHz * 1.5)
  const excursion = def.excursionBaja ? alt[def.guia].map(h => -h) : alt[def.guia]

  const crudas = def.salto
    ? segmentarSaltos(alt.talon.map((t, i) => (t + alt.pie[i]) / 2), alt.cadera, fps)
    : segmentarRepeticiones(excursion, fps, def.minAmplitud, def.concentricaPrimero)

  const parciales = crudas.map(rep => {
    const v = metricasVelocidad(hBarra, vel, rep, def.dirConcentrica, fps)
    let salto: ResultadoRep['salto']
    if (def.salto && rep.vuelo) {
      const tVuelo = (rep.vuelo[1] - rep.vuelo[0]) / fps
      const s = saltoPorVuelo(tVuelo)
      salto = { altura: s.altura, vuelo: tVuelo, profundidad: Math.max(0, alt.cadera[rep.inicio] - alt.cadera[rep.extremo]) }
      v.velPico = s.velDespegue
    }
    const checks = def.evaluar({ rep, m: metricas, c: cuadros, alt, ppm, fps, adelante, vel: v })
    return { ...rep, ...v, salto, checks, puntaje: puntajeDe(checks), consejo: consejoDe([checks], CONSEJO_LIMPIO), perdidaPct: 0 }
  })
  // La fatiga se mide en velocidad media; en el salto, en altura.
  const base = parciales.map(r => def.salto ? r.salto?.altura ?? 0 : r.velMedia)
  const perd = perdidas(base)
  const reps: ResultadoRep[] = parciales.map((r, i) => ({ ...r, perdidaPct: perd[i] }))

  // Zona crítica: el tramo más profundo de cada repetición o una métrica fuera de rango.
  const critico = cuadros.map((c, i) => def.live.some(f => f.rango !== undefined && !dentro(f.valor(metricas[i], c, ppm), f.rango)))
  for (const r of reps) {
    const piso = Math.min(excursion[r.inicio], excursion[r.fin]), pico = excursion[r.extremo]
    for (let i = r.inicio; i <= r.fin; i++) if (pico > piso && (excursion[i] - piso) / (pico - piso) > 0.85) critico[i] = true
  }

  const ultima = reps[reps.length - 1]
  const resumen: ResumenAnalisis = {
    totalReps: reps.length,
    puntaje: reps.length ? Math.round(reps.reduce((s, r) => s + r.puntaje, 0) / reps.length) : null,
    referencia: reps.length ? indiceReferencia(base) : 0,
    velPicoRep1: reps[0]?.velPico ?? null,
    velPicoUltima: ultima?.velPico ?? null,
    velMedia: reps.length ? reps.reduce((s, r) => s + r.velMedia, 0) / reps.length : null,
    perdidaUltima: ultima ? ultima.perdidaPct : null,
    consejo: reps.length ? consejoDe(reps.map(r => r.checks), CONSEJO_LIMPIO)
      : 'No se detectaron repeticiones completas. Revisá que el cuerpo entero se vea de perfil y que el video incluya la serie.',
    mejorSalto: def.salto && reps.length ? Math.max(...reps.map(r => r.salto?.altura ?? 0)) : null,
  }
  return { def, serie, ppm, adelante, plomadaX, metricas, alt, hBarra, vel, critico, reps, resumen }
}

/** La repetición en curso en el cuadro f: la que lo contiene, o la última empezada. */
export function repEnCuadro(reps: ResultadoRep[], f: number): ResultadoRep | null {
  let actual: ResultadoRep | null = null
  for (const r of reps) if (r.inicio <= f) actual = r
  return actual
}

/**
 * Cuadro equivalente de la repetición de referencia para dibujar la silueta
 * fantasma: se recorre en proporción a la fase (bajada con bajada, subida con subida).
 */
export function cuadroFantasma(a: Analisis, f: number, ref = 0): number | null {
  const r = repEnCuadro(a.reps, f)
  const R = a.reps[ref]
  if (!r || !R || r === R || f > r.fin) return null
  const interp = (x: number, x0: number, x1: number, y0: number, y1: number) => x1 > x0 ? y0 + (y1 - y0) * (x - x0) / (x1 - x0) : y0
  return Math.round(f <= r.extremo ? interp(f, r.inicio, r.extremo, R.inicio, R.extremo) : interp(f, r.extremo, r.fin, R.extremo, R.fin))
}
