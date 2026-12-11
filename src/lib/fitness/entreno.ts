import { z } from 'zod'
import { fechaSchema, idSchema } from './validacion.ts'
import { lunesDe, type SesionFitPlan } from './sesiones.ts'
import { extraSchema, volumenSerie } from './seriesExtra.ts'

// El registro viaja entero en cada sincronización (estado, no eventos): así un reintento
// después de perder señal es idempotente y desmarcar una serie también llega al servidor.
const serieRealSchema = z.object({
  serie_plan_id: idSchema, reps: z.number().int().min(0).max(1000), kg: z.number().min(0).max(2000),
  rir: z.number().min(0).max(10).nullable().default(null), hecha_at: z.string().datetime({ offset: true }),
  // Lados, sub-series o mancuerna (src/lib/fit/seriesExtra.ts). Opcional: los registros viejos que
  // quedaron en el celu sin enviar siguen siendo válidos.
  extra: extraSchema.nullable().optional(),
})
export const registroSchema = z.object({
  sesion_id: idSchema, inicio_at: z.string().datetime({ offset: true }),
  series: z.array(serieRealSchema).max(1500).refine(s => new Set(s.map(x => x.serie_plan_id)).size === s.length, 'Serie repetida'),
  rpe_ejercicios: z.array(z.object({ sesion_ejercicio_id: idSchema, rpe: z.number().int().min(1).max(10) })).max(300)
    .refine(s => new Set(s.map(x => x.sesion_ejercicio_id)).size === s.length, 'Ejercicio repetido'),
  fin: z.object({
    rpe_sesion: z.number().int().min(1).max(10), duracion_real_min: z.number().int().min(1).max(720),
    comentario: z.string().max(2000).default(''),
    // Día (del celu) en que la terminó: la sesión pasa a ese día si estaba planificada para otro.
    fecha: fechaSchema.optional(),
  }).nullable().default(null),
  // Nota fija del alumno por ejercicio y nota del día por ejercicio de la sesión ("" la borra).
  notas_ejercicio: z.array(z.object({ ejercicio_id: idSchema, texto: z.string().max(500) })).max(100).optional(),
  notas_sesion: z.array(z.object({ sesion_ejercicio_id: idSchema, texto: z.string().max(1000) })).max(300).optional(),
  // Aceptó el ajuste sugerido por un bienestar bajo.
  ajuste: z.string().max(200).nullable().optional(),
})
export type Registro = z.infer<typeof registroSchema>
export type SerieReal = Registro['series'][number]
export type UltimaVez = { ejercicio_id: number; kg: number; reps: number; fecha: string; series?: { kg: number; reps: number }[] }

type SesionHoy = Pick<SesionFitPlan, 'id' | 'fecha' | 'hora' | 'estado'> & { inicio_at?: string | null }
const enOrden = <T extends SesionHoy>(ss: T[]) => ss.sort((a, b) => a.fecha.localeCompare(b.fecha) || Number(!!b.inicio_at) - Number(!!a.inicio_at) || (a.hora || '99').localeCompare(b.hora || '99') || a.id - b.id)

/**
 * La que le quedó sin hacer de un día anterior de esta semana (la más vieja). Se ofrece para
 * recuperarla: si el lunes no pudo ir, el martes la hace y no le cuenta como faltada.
 * Las de semanas pasadas ya no se ofrecen: esa semana la planifica de nuevo el profe.
 */
export function sesionAtrasada<T extends SesionHoy>(sesiones: T[], hoy: string): T | null {
  const lunes = lunesDe(hoy)
  return enOrden(sesiones.filter(s => s.estado === 'planificada' && s.fecha >= lunes && s.fecha < hoy))[0] || null
}

/** La de hoy primero (la que ya se empezó antes que otra); después la atrasada de esta semana; si no, la próxima planificada. */
export function sesionParaHoy<T extends SesionHoy>(sesiones: T[], hoy: string): T | null {
  const deHoy = enOrden(sesiones.filter(s => s.estado !== 'hecha' && s.fecha === hoy))[0]
  return deHoy || sesionAtrasada(sesiones, hoy) || enOrden(sesiones.filter(s => s.estado === 'planificada' && s.fecha > hoy))[0] || null
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
function fechaCorta(iso?: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '')
  return m ? `${Number(m[3])} ${MESES[Number(m[2]) - 1] ?? ''}`.trim() : ''
}

export function textoUltimaVez(u?: UltimaVez | null): string {
  if (!u) return 'Primera vez con este ejercicio'
  if (u.series?.length) {
    const cuando = fechaCorta(u.fecha)
    const prefijo = cuando ? `La última vez (${cuando}): ` : 'La última vez: '
    const pesos = new Set(u.series.map(s => s.kg))
    if (pesos.size === 1) return `${prefijo}${formatoKg(u.series[0].kg)} kg × ${u.series.map(s => s.reps).join(' · ')}`
    return `${prefijo}${u.series.map(s => `${formatoKg(s.kg)}×${s.reps}`).join(' · ')} kg`
  }
  return `La última vez: ${formatoKg(u.kg)} kg × ${u.reps}`
}
export const formatoKg = (kg: number) => Number.isInteger(kg) ? String(kg) : kg.toFixed(1).replace('.', ',')

/** Minutos desde que tocó Empezar; se ofrece como valor inicial y el cliente lo corrige. */
export function duracionMin(inicioIso: string, ahora = Date.now()): number {
  const min = Math.round((ahora - Date.parse(inicioIso)) / 60000)
  return Number.isFinite(min) ? Math.min(720, Math.max(1, min)) : 1
}

/** Valor sugerido al abrir una serie: el objetivo del profe y, si no puso kilos, la última vez. */
export function sugerencia(serie: { kg_obj: number | null; reps_obj: string }, ultima?: UltimaVez | null) {
  // Solo completar automáticamente una cantidad o rango de reps inequívoco.
  // Un tiempo (30 s, 1:30), «al fallo» o una indicación libre no son reps realizadas.
  const cantidad = /^\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?\s*(?:reps?|repeticiones)?\s*$/i.exec(serie.reps_obj)
  const reps = cantidad ? Number(cantidad[2] || cantidad[1]) : 0
  return { kg: serie.kg_obj ?? ultima?.kg ?? 0, reps }
}

export function progreso(plan: Pick<SesionFitPlan, 'bloques'>, series: Pick<SerieReal, 'serie_plan_id'>[]) {
  const ids = new Set(series.map(s => s.serie_plan_id))
  let total = 0, hechas = 0
  for (const b of plan.bloques) for (const e of b.ejercicios) for (const s of e.series) { total++; if (s.id && ids.has(s.id)) hechas++ }
  return { total, hechas, pct: total ? Math.round(hechas / total * 100) : 0 }
}

export const tonelaje = (series: Pick<SerieReal, 'kg' | 'reps' | 'extra'>[]) => series.reduce((t, s) => t + volumenSerie(s.kg, s.reps, s.extra), 0)

/** Segundos que faltan del descanso; nunca negativo, aunque el celu se haya dormido en el medio. */
export function descansoRestante(finMs: number | null, ahora = Date.now()): number {
  return finMs ? Math.max(0, Math.ceil((finMs - ahora) / 1000)) : 0
}

export type Descanso = { seg: number; tipo: 'serie' | 'ejercicio' }
type EjDescanso = { descanso_seg?: number | null; descanso_post_seg?: number | null; series: { id?: number }[] }
/**
 * El descanso que arranca al marcar una serie. Si con esa serie se completó el ejercicio, va el de
 * entre ejercicios (o el de entre series, si el profe no cargó otro); en el último ejercicio no hay.
 */
export function descansoAlMarcar(ej: EjDescanso, hechas: Set<number>, hayOtroEjercicio: boolean): Descanso | null {
  const completo = ej.series.length > 0 && ej.series.every(s => s.id !== undefined && hechas.has(s.id))
  const entreSeries = Number(ej.descanso_seg) || 0
  if (!completo) return entreSeries > 0 ? { seg: entreSeries, tipo: 'serie' } : null
  if (!hayOtroEjercicio) return null
  const post = ej.descanso_post_seg === null || ej.descanso_post_seg === undefined ? entreSeries : Number(ej.descanso_post_seg) || 0
  return post > 0 ? { seg: post, tipo: 'ejercicio' } : null
}

/** Segundos antes del final en que se avisa "te quedan 10 s". En descansos cortos no tiene sentido. */
export const AVISO_PREVIO_SEG = 10
export const llevaAvisoPrevio = (totalSeg: number) => totalSeg > AVISO_PREVIO_SEG + 5
