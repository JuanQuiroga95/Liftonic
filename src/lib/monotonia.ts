// ─── Monotonía y strain (Foster) ─────────────────────────────────────────────
//
// Dos números que describen la SEMANA, no el día, y que responden algo que la
// carga total sola no contesta: si el trabajo estuvo bien repartido o si fueron
// siete días iguales.
//
// La monotonía es la carga media diaria dividida por su desvío estándar. Cuando
// todos los días se parecen, el desvío es chico y la monotonía se dispara. Dos
// semanas pueden sumar la misma carga total y ser muy distintas: 3000 UA en tres
// días fuertes con descanso real no es lo mismo que 3000 UA repartidas en siete
// días mediocres.
//
// El strain multiplica la carga semanal por la monotonía: es "cuánto" ajustado
// por "qué tan parejo".
//
// Los días sin entrenar cuentan como carga 0 y entran en el cálculo. Es la
// convención original y es la que hace que el número signifique algo: si se
// excluyeran, una semana de tres sesiones idénticas daría desvío 0 y monotonía
// infinita, cuando en realidad esa semana tuvo cuatro días de descanso.

export interface ResumenSemanal {
  cargaTotal: number
  cargaMedia: number
  desvio: number
  /** null cuando no se puede calcular (ver monotonia()). */
  monotonia: number | null
  strain: number | null
  diasConCarga: number
  /** Motivo por el que monotonía quedó en null, para poder explicarlo en pantalla. */
  motivo?: 'sin_datos' | 'sin_variacion'
  /** true si la semana todavía no terminó: el número es provisorio. */
  parcial: boolean
}

export const DIAS_SEMANA = 7

/**
 * Carga de los días de la semana, completando con 0 los que no tienen registro:
 * son descanso, y el descanso es parte de cómo se distribuyó la semana.
 *
 * `dias` permite acortar la ventana para una semana EN CURSO. Al probar esto
 * contra datos reales apareció el problema: si el lunes se entrenó y todavía es
 * lunes, los otros seis días cuentan como descanso, el desvío se infla y la
 * semana aparece como la más variada del plantel. Midiendo solo sobre los días
 * transcurridos el número deja de mentir.
 */
export function completarSemana(cargasPorDia: number[], dias = DIAS_SEMANA): number[] {
  const n = Math.max(1, Math.min(DIAS_SEMANA, Math.round(dias)))
  const out = cargasPorDia.slice(0, n).map(c => Number(c) || 0)
  while (out.length < n) out.push(0)
  return out
}

function media(xs: number[]): number {
  return xs.reduce((s, x) => s + x, 0) / xs.length
}

/**
 * Desvío estándar POBLACIONAL (divide por n, no por n-1).
 *
 * No es un detalle menor: la semana no es una muestra de la que se infiere algo,
 * son los siete días completos. Foster usa el poblacional, y usar el muestral
 * daría monotonías sistemáticamente más bajas que las publicadas.
 */
export function desvioPoblacional(xs: number[]): number {
  if (xs.length === 0) return 0
  const m = media(xs)
  return Math.sqrt(media(xs.map(x => (x - m) ** 2)))
}

/**
 * Monotonía de una semana. Devuelve null si no hay carga (nada que describir) o
 * si todos los días son idénticos (desvío 0: la división no existe).
 *
 * El caso "todos idénticos" es real: siete días de descanso, o un plantel al que
 * se le carga siempre el mismo valor por defecto.
 */
export function monotonia(cargasPorDia: number[], dias = DIAS_SEMANA): number | null {
  const semana = completarSemana(cargasPorDia, dias)
  const total = semana.reduce((s, c) => s + c, 0)
  if (total === 0) return null
  const sd = desvioPoblacional(semana)
  if (sd === 0) return null
  return redondear(media(semana) / sd, 2)
}

/**
 * `dias` = días transcurridos de la semana. Para una semana cerrada son 7; para
 * la semana en curso, los que van. Con menos de 3 días no se calcula monotonía:
 * describir la distribución de dos días no dice nada útil.
 */
export function resumenSemanal(cargasPorDia: number[], dias = DIAS_SEMANA): ResumenSemanal {
  const n = Math.max(1, Math.min(DIAS_SEMANA, Math.round(dias)))
  const parcial = n < DIAS_SEMANA
  const semana = completarSemana(cargasPorDia, n)
  const cargaTotal = semana.reduce((s, c) => s + c, 0)
  const cargaMedia = redondear(media(semana), 1)
  const sd = redondear(desvioPoblacional(semana), 1)
  const diasConCarga = semana.filter(c => c > 0).length
  const base = { cargaTotal, cargaMedia, desvio: sd, diasConCarga, parcial }

  if (cargaTotal === 0) {
    return { ...base, cargaMedia: 0, desvio: 0, monotonia: null, strain: null, diasConCarga: 0, motivo: 'sin_datos' }
  }
  if (n < 3) {
    return { ...base, monotonia: null, strain: null, motivo: 'sin_datos' }
  }
  const mono = monotonia(semana, n)
  if (mono === null) {
    return { ...base, monotonia: null, strain: null, motivo: 'sin_variacion' }
  }
  return { ...base, monotonia: mono, strain: Math.round(cargaTotal * mono) }
}

// ── Lectura de la monotonía ──────────────────────────────────────────────────
// El umbral de 2,0 como señal de alarma viene del trabajo original de Foster.
// Son orientativos, no un diagnóstico: una monotonía alta en una semana de
// pretemporada con mucho volumen parejo puede ser exactamente lo planificado.

export type NivelMonotonia = 'variada' | 'atencion' | 'alta' | 'sin_dato'

export function nivelMonotonia(m: number | null): NivelMonotonia {
  if (m === null) return 'sin_dato'
  if (m < 1.5) return 'variada'
  if (m < 2.0) return 'atencion'
  return 'alta'
}

export const ETIQUETA_MONOTONIA: Record<NivelMonotonia, string> = {
  variada:  'Semana variada',
  atencion: 'Poca variación',
  alta:     'Semana monótona',
  sin_dato: 'Sin datos',
}

export const COLOR_MONOTONIA: Record<NivelMonotonia, string> = {
  variada:  '#22c55e',
  atencion: '#f59e0b',
  alta:     '#ef4444',
  sin_dato: '#888888',
}

/** Cambio porcentual de una semana respecto de la anterior. */
export function cambioSemanal(actual: number, anterior: number): number | null {
  if (!anterior) return null
  return redondear(((actual - anterior) / anterior) * 100, 1)
}

function redondear(n: number, decimales: number): number {
  const f = 10 ** decimales
  return Math.round(n * f) / f
}

// ─── Monotonía móvil, día por día ────────────────────────────────────────────
//
// `resumenSemanal` contesta por una semana cerrada. Para el informe de un ciclo
// de concentración hace falta otra cosa: una fila por día, con la monotonía de
// la ventana que termina ese día, para poder ver si el ciclo se fue aplanando.
//
// La ventana NO mira hacia atrás del inicio del período, y esto es deliberado.
// En una selección el jugador llega de su club, donde entrenó cosas que la app
// no tiene cargadas: esos días entrarían como carga 0 y dispararían el desvío,
// devolviendo una monotonía baja que no significa nada. Recortando la ventana
// al ciclo, el número habla solo de lo que efectivamente se midió.
//
// La contracara es que los primeros días tienen menos de 7 días detrás. Se
// resuelve como ya lo resuelve el z-score en src/lib/zscore.ts: se calcula con
// lo que hay a partir de un mínimo, y el resultado dice sobre cuántos días se
// apoya para que la pantalla pueda marcarlo como provisorio en vez de mostrar
// un número con una seguridad que no tiene.

/** Días mínimos de ventana para que la monotonía signifique algo. */
export const MIN_DIAS_MOVIL = 4

export interface PuntoMonotonia {
  fecha: string
  /** Carga de ESE día (0 si no entrenó). */
  carga: number
  monotonia: number | null
  strain: number | null
  /** Cuántos días abarcó la ventana que se usó. */
  dias: number
  /** true cuando la ventana quedó más corta que `ventana`: el número es provisorio. */
  parcial: boolean
  /** Por qué no hay número, cuando no lo hay. */
  motivo?: 'ventana_corta' | 'sin_datos' | 'sin_variacion'
}

/**
 * Una fila por día entre `desde` y `hasta`, con la monotonía y el strain de la
 * ventana móvil que termina en ese día.
 *
 * `cargasPorFecha` se indexa por fecha ISO (`2026-09-01`). Los días que no
 * están cuentan como 0: no entrenar es parte de cómo se repartió la carga, la
 * misma convención que usa `completarSemana`.
 */
export function serieMonotoniaMovil(
  cargasPorFecha: Record<string, number>,
  desde: string,
  hasta: string,
  ventana = DIAS_SEMANA,
): PuntoMonotonia[] {
  const fechas: string[] = []
  for (let f = desde; f <= hasta; f = sumarUnDia(f)) {
    fechas.push(f)
    if (fechas.length > 400) break   // guarda contra un rango mal formado
  }

  return fechas.map((fecha, i) => {
    const carga = Number(cargasPorFecha[fecha]) || 0
    const largo = Math.min(ventana, i + 1)

    if (largo < MIN_DIAS_MOVIL) {
      return { fecha, carga, monotonia: null, strain: null, dias: largo, parcial: true, motivo: 'ventana_corta' as const }
    }

    const cargas: number[] = []
    for (let k = largo - 1; k >= 0; k--) cargas.push(Number(cargasPorFecha[fechas[i - k]]) || 0)

    const r = resumenVentana(cargas)
    return {
      fecha,
      carga,
      monotonia: r.monotonia,
      strain: r.strain,
      dias: largo,
      parcial: largo < ventana,
      motivo: r.motivo,
    }
  })
}

/** Suma un día a una fecha ISO sin depender de la zona horaria del navegador. */
function sumarUnDia(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d + 1)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`
}

// ─── Monotonía por tramos del ciclo ──────────────────────────────────────────
//
// La pregunta del profe no es "cuánto dio la monotonía" sino "¿fluctuó a lo
// largo de la concentración?". Un solo número del ciclo entero no la contesta:
// diez días parejos y diez días con la primera mitad dura y la segunda floja
// pueden dar la misma monotonía global.
//
// Así que el ciclo se parte en tramos y cada tramo se mide por separado, con la
// fórmula de siempre. En un ciclo de 10 días son dos tramos de 5, que es
// exactamente como lo pidió.
//
// El resto se absorbe en el último tramo en vez de quedar suelto: un tramo de
// dos o tres días daría un número inestable y el informe lo mostraría al lado
// de los otros como si valiera lo mismo.

export interface TramoMonotonia extends ResumenSemanal {
  desde: string
  hasta: string
  /** "Días 1–5", para el encabezado de la fila. */
  etiqueta: string
  dias: number
}

export function tramosMonotonia(
  cargasPorFecha: Record<string, number>,
  desde: string,
  hasta: string,
  largoTramo = 5,
): TramoMonotonia[] {
  const fechas: string[] = []
  for (let f = desde; f <= hasta; f = sumarUnDia(f)) {
    fechas.push(f)
    if (fechas.length > 400) break
  }
  if (fechas.length < MIN_DIAS_MOVIL) return []

  // Los cortes, con el sobrante pegado al último tramo.
  const cortes: [number, number][] = []
  for (let i = 0; i < fechas.length; i += largoTramo) {
    cortes.push([i, Math.min(i + largoTramo, fechas.length) - 1])
  }
  if (cortes.length > 1) {
    const ultimo = cortes[cortes.length - 1]
    if (ultimo[1] - ultimo[0] + 1 < MIN_DIAS_MOVIL) {
      cortes[cortes.length - 2][1] = ultimo[1]
      cortes.pop()
    }
  }

  return cortes.map(([ini, fin]) => {
    const cargas = fechas.slice(ini, fin + 1).map(f => Number(cargasPorFecha[f]) || 0)
    return {
      ...resumenVentana(cargas),
      parcial: cargas.length !== largoTramo,
      desde: fechas[ini],
      hasta: fechas[fin],
      etiqueta: `Días ${ini + 1}–${fin + 1}`,
      dias: cargas.length,
    }
  })
}

/** La monotonía del ciclo entero, como número de cabecera. */
export function monotoniaDelCiclo(
  cargasPorFecha: Record<string, number>,
  desde: string,
  hasta: string,
): ResumenSemanal | null {
  const cargas: number[] = []
  for (let f = desde; f <= hasta; f = sumarUnDia(f)) {
    cargas.push(Number(cargasPorFecha[f]) || 0)
    if (cargas.length > 400) break
  }
  if (cargas.length < MIN_DIAS_MOVIL) return null
  return resumenVentana(cargas)
}

/**
 * La misma cuenta que `resumenSemanal` pero sobre una ventana de cualquier
 * largo. No se reusa aquella porque `completarSemana` recorta a siete días a
 * propósito —es una función de la SEMANA— y un ciclo de concentración puede
 * durar quince: pasarle diez días devolvía los primeros siete y el informe
 * reportaba una carga total menor que la real.
 *
 * `parcial` queda en false: acá la ventana es la que se pidió, y quien llama
 * decide si además está incompleta.
 */
function resumenVentana(cargas: number[]): ResumenSemanal {
  const xs = cargas.map(c => Number(c) || 0)
  const n = Math.max(1, xs.length)
  const cargaTotal = xs.reduce((s, c) => s + c, 0)
  const base = {
    cargaTotal,
    cargaMedia: redondear(media(xs), 1),
    desvio: redondear(desvioPoblacional(xs), 1),
    diasConCarga: xs.filter(c => c > 0).length,
    parcial: false,
  }

  if (cargaTotal === 0) {
    return { ...base, cargaMedia: 0, desvio: 0, monotonia: null, strain: null, diasConCarga: 0, motivo: 'sin_datos' }
  }
  if (n < 3) {
    return { ...base, monotonia: null, strain: null, motivo: 'sin_datos' }
  }
  const sd = desvioPoblacional(xs)
  if (sd === 0) {
    return { ...base, monotonia: null, strain: null, motivo: 'sin_variacion' }
  }
  const mono = redondear(media(xs) / sd, 2)
  return { ...base, monotonia: mono, strain: Math.round(cargaTotal * mono) }
}
