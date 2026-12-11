import { z } from 'zod'
import { fechaSchema, idSchema } from './validacion.ts'
import { addDays, localDateStr, parseLocalDate } from '../localDate.ts'

export const TIPOS_BLOQUE = ['entrada_calor', 'fuerza', 'circuito', 'emom', 'amrap', 'hiit', 'cardio', 'movilidad', 'vuelta_calma'] as const
export const TIPOS_SERIE = ['aproximacion', 'efectiva', 'drop', 'rest-pause', 'myo', 'al_fallo'] as const
const objetivo = (max: number) => z.number().min(0).max(max).nullable().default(null)
// Al editar, el plan vuelve tal como lo devuelve la base, donde un texto vacío puede ser NULL.
// `.default('')` solo cubre el campo ausente, no el null: sin esto, editar una sesión con un
// tempo o una nota en NULL se rechazaba entera y el profe no veía el cambio.
const texto = (max: number) => z.string().max(max).nullish().transform(v => v ?? '')
const entero = (min: number, max: number, def: number) => z.number().int().min(min).max(max).nullish().transform(v => v ?? def)
export const serieSchema = z.object({
  tipo: z.enum(TIPOS_SERIE).default('efectiva'), // Vacío vale en los bloques por tiempo (HIIT, Tabata): ahí manda el reloj, no las reps.
  // La prescripción es texto: además de 8-10 admite «30 s», «10 por lado» o «al fallo».
  // Las repeticiones realizadas se validan por separado como números en el registro.
  reps_obj: z.string().trim().max(80, 'Usá hasta 80 caracteres en las repeticiones.'),
  kg_obj: objetivo(2000), rir_obj: objetivo(10), rpe_obj: objetivo(10), pct_1rm: objetivo(150),
})
export const ejercicioPlanSchema = z.object({
  ejercicio_id: idSchema, nombre: z.string().max(200).nullish(), video_url: z.string().nullish(), video_tipo: z.string().nullish(),
  // Lo trae la vista desde la biblioteca; solo se muestra, no se guarda con la sesión.
  objetivo: z.string().nullish(), descripcion: z.string().nullish(),
  superserie_grupo: texto(20), descanso_seg: entero(0, 3600, 90),
  // Al terminar el ejercicio, antes del siguiente. Vacío = el mismo que entre series (así siguen las sesiones viejas).
  descanso_post_seg: z.number().int().min(0).max(3600).nullish().transform(v => v ?? null),
  tempo: texto(40), notas_profe: texto(3000), series: z.array(serieSchema).min(1).max(50),
})
export const bloqueSchema = z.object({
  tipo: z.enum(TIPOS_BLOQUE), nombre: texto(150), rondas: entero(1, 100, 1),
  trabajo_seg: objetivo(7200), pausa_seg: objetivo(3600), notas: texto(3000),
  // Vueltas al circuito y su descanso (ver src/lib/fit/bloques.ts). Vacío = una sola vuelta.
  ciclos: z.number().int().min(1).max(50).nullish().transform(v => v ?? null),
  descanso_ciclos_seg: z.number().min(0).max(3600).nullish().transform(v => v ?? null),
  ejercicios: z.array(ejercicioPlanSchema).max(50),
})
export const planSesionSchema = z.object({
  titulo: z.string().trim().min(1).max(150), objetivo: texto(3000),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullish(),
  duracion_plan_min: z.number().int().min(1).max(720).nullable().default(null),
  bloques: z.array(bloqueSchema).min(1).max(30),
})
export const crearSesionesSchema = z.object({
  cliente_ids: z.array(idSchema).min(1).max(100), fecha: fechaSchema,
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().default(null), plan: planSesionSchema,
  repetir_dias: z.number().int().min(1).max(365).optional(), hasta: fechaSchema.optional(),
  fechas: z.array(fechaSchema).max(366).optional(),
  // Copias de una sesión: varios días, pero cada una suelta (no se unen como rutina).
  sueltas: z.boolean().optional(),
})
export type SeriePlan = z.infer<typeof serieSchema> & { id?: number }
export type EjercicioPlan = Omit<z.infer<typeof ejercicioPlanSchema>, 'series'> & { id?: number; series: SeriePlan[] }
export type BloquePlan = Omit<z.infer<typeof bloqueSchema>, 'ejercicios'> & { id?: number; ejercicios: EjercicioPlan[] }
export type PlanSesion = Omit<z.infer<typeof planSesionSchema>, 'bloques'> & { bloques: BloquePlan[] }
export type SesionFitPlan = PlanSesion & { id: number; cliente_id: number; fecha: string; hora: string | null; estado: 'planificada' | 'hecha' | 'salteada'; version: number; cliente_nombre?: string; rutina_siguientes?: number; duracion_real_min?: number; rpe_sesion?: number; comentario_cliente?: string }
export const serieVacia = (): SeriePlan => ({ tipo: 'efectiva', reps_obj: '8-10', kg_obj: null, rir_obj: null, rpe_obj: null, pct_1rm: null })

/** Cambia la cantidad de series copiando la última (así no se pierden kg ni RIR ya cargados). */
export function ajustarSeries(series: SeriePlan[], cantidad: number): SeriePlan[] {
  const n = Math.min(50, Math.max(1, Math.trunc(cantidad) || 1))
  if (n <= series.length) return series.slice(0, n)
  const base = series.at(-1) || serieVacia()
  return [...series, ...Array.from({ length: n - series.length }, () => ({ ...base, id: undefined }))]
}
/** Las reps comunes a todas las series, o '' si el profe las diferenció serie por serie. */
export function repsComunes(series: SeriePlan[]): string {
  return series.length && series.every(r => r.reps_obj === series[0].reps_obj) ? series[0].reps_obj : ''
}

export function etiquetaReps(reps: string): string {
  const valor = reps.trim()
  if (!valor) return 'Por tiempo'
  return /^\d{1,3}(?:\s*[-–—]\s*\d{1,3})?$/.test(valor) ? `${valor} reps` : valor
}

/**
 * Los segundos de una serie por tiempo («30 seg», «45 s», «40"», «1 min», «1:30»),
 * o null si va por repeticiones. Con segundos, el cliente tiene el contador en la serie.
 */
export function segundosSerie(reps: string): number | null {
  const v = reps.trim().toLowerCase()
  const mmss = v.match(/^(\d{1,2}):([0-5]\d)$/)
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]) || null
  const m = v.match(/^(\d{1,4})\s*(s|seg|segs|segundos?|"|''|min|mins|minutos?|')$/)
  if (!m) return null
  const n = Number(m[1]) * (m[2].startsWith('m') || m[2] === "'" ? 60 : 1)
  return n > 0 && n <= 3600 ? n : null
}
export const repsSegundos = (seg: number) => `${seg} seg`

/**
 * El resumen corto de un ejercicio para su tarjeta en el constructor: «4×8»,
 * «3×8-10 · 70 kg», «4 series» si las reps cambian serie a serie. En los
 * bloques por tiempo no hay series: van las reps si las hay, o «por tiempo».
 */
export function resumenSeries(ex: Pick<EjercicioPlan, 'series'>, porTiempo = false): string {
  const reps = repsComunes(ex.series)
  const kgs = ex.series.map(s => s.kg_obj)
  const kg = kgs.length && kgs[0] !== null && kgs.every(k => k === kgs[0]) ? ` · ${String(kgs[0]).replace('.', ',')} kg` : ''
  if (porTiempo) return `${reps ? etiquetaReps(reps) : 'por tiempo'}${kg}`
  return `${reps ? `${ex.series.length}×${reps}` : `${ex.series.length} series`}${kg}`
}

/** Atajo adaptado del constructor de Liftonic, conservando rango y objetivo de esfuerzo. */
export function seriesDesdeAtajo(texto: string): SeriePlan[] | null {
  const m = /^(\d{1,2})\s*[x×]\s*(\d{1,3}(?:-\d{1,3})?)(?:\s*@\s*(RIR|RPE)\s*(\d+(?:\.\d+)?))?$/i.exec(texto.trim())
  if (!m || +m[1] < 1 || +m[1] > 50 || (m[4] && +m[4] > 10)) return null
  const [min, max] = m[2].split('-').map(Number)
  if (!min || (max !== undefined && max < min)) return null
  return Array.from({ length: +m[1] }, () => ({ ...serieVacia(), reps_obj: m[2], rir_obj: m[3]?.toUpperCase() === 'RIR' ? +m[4] : null, rpe_obj: m[3]?.toUpperCase() === 'RPE' ? +m[4] : null }))
}
/** Los días que eligió el profe: sin repetir y en orden. Si no eligió ninguno, el día de la sesión. */
export function fechasElegidas(fecha: string, fechas?: string[]): string[] {
  const lista = Array.from(new Set((fechas?.length ? fechas : [fecha]).map(f => fechaSchema.parse(f)))).sort()
  if (lista.length > 366) throw new Error('Elegí hasta 366 días por vez.')
  return lista
}
export function fechasRepetidas(fecha: string, cada?: number, hasta?: string): string[] {
  fechaSchema.parse(fecha)
  if (!cada || !hasta) return [fecha]
  fechaSchema.parse(hasta)
  if (!Number.isInteger(cada) || cada < 1 || hasta < fecha) throw new Error('Repetición inválida')
  const fechas: string[] = []
  for (let dia = fecha; dia <= hasta; dia = addDays(dia, cada)) {
    if (fechas.length >= 366) throw new Error('Dividí la repetición en períodos de hasta 366 sesiones.')
    fechas.push(dia)
  }
  return fechas
}
export function lunesDe(fecha: string): string { const d = parseLocalDate(fecha); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return localDateStr(d) }
export function diasCalendario(fecha: string, vista: 'mes' | 'semana'): string[] {
  const d = parseLocalDate(fecha)
  if (vista === 'semana') return Array.from({ length: 7 }, (_, i) => addDays(lunesDe(fecha), i))
  const primero = localDateStr(new Date(d.getFullYear(), d.getMonth(), 1))
  const ultimo = localDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0))
  const inicio = lunesDe(primero), fin = addDays(lunesDe(ultimo), 6)
  const fechas: string[] = []
  for (let f = inicio; f <= fin; f = addDays(f, 1)) fechas.push(f)
  return fechas
}
