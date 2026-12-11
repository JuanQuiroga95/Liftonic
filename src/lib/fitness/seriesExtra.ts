// ─── Lo que una serie registra además de kg × reps ──────────────────────────
// Lados (unilaterales), sub-series (drop, rest-pause, myo-reps), mancuernas y
// asistidos; y las calculadoras de discos y de aproximación. Puro: lo usan el
// registro del alumno, el historial (récords, volumen, carga) y los tests.

import { z } from 'zod'
import { rm1 } from './fuerza.ts'

export const extraSchema = z.object({
  /** Reps de cada lado en un ejercicio unilateral. La serie guarda en `reps` el lado más flojo. */
  lados: z.object({ izq: z.number().int().min(0).max(1000), der: z.number().int().min(0).max(1000) }).optional(),
  /** Bajadas o mini-series dentro de la misma serie (drop set, rest-pause, myo-reps). */
  sub: z.array(z.object({ kg: z.number().min(0).max(2000), reps: z.number().int().min(0).max(1000) })).max(12).optional(),
  /** Ejercicio con dos mancuernas: `kg` es el peso de cada una (como lo anota siempre el alumno) y el volumen cuenta las dos. */
  mancuerna: z.boolean().optional(),
}).strict()
export type ExtraSerie = z.infer<typeof extraSchema>

/** Lo nuevo de una sesión que manda /api/fitness/entreno (ver src/lib/fit/registroExtras.ts). */
export interface ExtrasSesion {
  ejercicios: { id: number; asistido: boolean; unilateral: boolean; equipamiento: string | null }[]
  notas_fijas: { ejercicio_id: number; texto: string }[]
  notas_hoy: { sesion_ejercicio_id: number; texto: string }[]
  notas_previas: { ejercicio_id: number; texto: string; fecha: string }[]
  reemplazos: { sesion_ejercicio_id: number; original_id: number; original: string }[]
  ajuste: string | null
  peso: number | null
}
export const EXTRAS_VACIOS: ExtrasSesion = { ejercicios: [], notas_fijas: [], notas_hoy: [], notas_previas: [], reemplazos: [], ajuste: null, peso: null }

/** Tipos de serie con bajadas o mini-series que se cargan dentro de la misma serie. */
export const TIPOS_CON_SUB = new Set(['drop', 'rest-pause', 'myo'])

export const ETIQUETA_SERIE: Record<string, string> = {
  aproximacion: 'Aproximación', efectiva: 'Efectiva', drop: 'Drop set', 'rest-pause': 'Rest-pause', myo: 'Myo-reps', al_fallo: 'Al fallo',
}

/**
 * Reps de cada lado en una prescripción unilateral ("10 por lado", "8-10 c/lado", "12"):
 * el tope del rango. Solo para prellenar izquierda y derecha; un tiempo o "al fallo" da 0.
 */
export function repsPorLado(repsObj: string): number {
  const m = /^\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?\s*(?:reps?|repeticiones)?\s*(?:por\s+lado|c\/\s*lado|cada\s+lado|x\s*lado)?\s*$/i.exec(repsObj)
  return m ? Number(m[2] || m[1]) : 0
}

/** Repeticiones que cuentan para el volumen: los dos lados si es unilateral. */
export function repsTotales(reps: number, extra?: ExtraSerie | null): number {
  return extra?.lados ? extra.lados.izq + extra.lados.der : reps
}

/** Volumen (kg × reps) de la serie completa: lados, sub-series y las dos mancuernas incluidos. */
export function volumenSerie(kg: number, reps: number, extra?: ExtraSerie | null): number {
  const base = kg * repsTotales(reps, extra) + (extra?.sub ?? []).reduce((t, s) => t + s.kg * s.reps, 0)
  return extra?.mancuerna ? base * 2 : base
}

/**
 * Carga real de un asistido: el peso del cuerpo menos la ayuda. Sin peso corporal
 * cargado no se puede saber, y devuelve null (no se cuenta como kilos levantados).
 */
export function cargaNeta(asistencia: number, pesoCorporal: number | null): number | null {
  if (!pesoCorporal || pesoCorporal <= 0) return null
  return Math.max(0, Math.round((pesoCorporal - asistencia) * 10) / 10)
}

/**
 * Una fila del historial lista para récords, volumen y carga: en los asistidos `kg`
 * pasa a ser la carga neta (así "más kilos" vuelve a significar progreso) y `volumen`
 * suma lados y sub-series.
 */
export function normalizarSerie<T extends { kg: number; reps: number; extra?: unknown; asistido?: boolean | null }>(
  s: T, pesoCorporal: number | null,
): T & { kg: number; volumen: number; asistencia?: number } {
  const parsed = s.extra == null ? null : extraSchema.safeParse(s.extra)
  const extra = parsed?.success ? parsed.data : null
  if (s.asistido) {
    const kg = cargaNeta(s.kg, pesoCorporal) ?? 0
    return { ...s, kg, asistencia: s.kg, volumen: volumenSerie(kg, s.reps, extra ? { lados: extra.lados } : null) }
  }
  return { ...s, volumen: volumenSerie(s.kg, s.reps, extra) }
}

/** Volumen de una serie del historial, ya normalizada o no. */
export const volumenDe = (s: { kg: number; reps: number; volumen?: number }) => s.volumen ?? s.kg * s.reps

const kgTxt = (kg: number) => Number.isInteger(kg) ? String(kg) : kg.toFixed(1).replace('.', ',')

/** Lo que hizo en una serie, como lo lee el profe: "2 × 20 kg × 10", "40 kg × 10 + 30×6", "15 kg de asistencia × 8". */
export function textoRealizado(kg: number, reps: number, extra?: ExtraSerie | null, asistido = false): string {
  const peso = extra?.mancuerna ? `2 × ${kgTxt(kg)} kg` : asistido ? `${kgTxt(kg)} kg de asistencia` : `${kgTxt(kg)} kg`
  const repeticiones = extra?.lados ? `${extra.lados.izq} izq / ${extra.lados.der} der` : String(reps)
  const subs = (extra?.sub ?? []).map(x => `${kgTxt(x.kg)}×${x.reps}`).join(' + ')
  return `${peso} × ${repeticiones}${subs ? ` + ${subs}` : ''}`
}

// ─── Récord en vivo ─────────────────────────────────────────────────────────

export type Mejor = { kg: number; rm: number }
export type RecordVivo = { tipo: 'kg' | '1rm'; valor: number } | null

/**
 * ¿Esta serie supera la mejor marca del ejercicio? La primera vez no hay marca (es la
 * base, no un récord), igual que en el historial. Kilos primero; si no, el 1RM estimado.
 */
export function recordEnVivo(kg: number, reps: number, rir: number | null, mejor: Mejor | undefined): RecordVivo {
  if (!mejor || !(kg > 0) || !(reps > 0)) return null
  if (kg > mejor.kg) return { tipo: 'kg', valor: kg }
  const rm = rm1(kg, reps, rir) ?? 0
  if (rm > mejor.rm + 0.05) return { tipo: '1rm', valor: Math.round(rm * 10) / 10 }
  return null
}

/** La marca se actualiza con cada serie marcada, así el segundo récord de la sesión también se festeja. */
export function sumarAMejor(mejor: Mejor | undefined, kg: number, reps: number, rir: number | null): Mejor {
  const rm = kg > 0 && reps > 0 ? rm1(kg, reps, rir) ?? 0 : 0
  return { kg: Math.max(mejor?.kg ?? 0, kg), rm: Math.max(mejor?.rm ?? 0, rm) }
}

// ─── Calculadoras ───────────────────────────────────────────────────────────

export const DISCOS_DEFECTO = [25, 20, 15, 10, 5, 2.5, 1.25]
export const BARRA_DEFECTO = 20

/**
 * Discos por lado para llegar a `objetivo` con una barra de `barra` kg, usando los
 * discos disponibles (de a pares). Si no se llega exacto, devuelve lo más cercano por debajo.
 */
export function discosPorLado(objetivo: number, barra = BARRA_DEFECTO, disponibles = DISCOS_DEFECTO) {
  const lado = (objetivo - barra) / 2
  if (!(lado > 0)) return { porLado: [] as number[], total: barra, exacto: Math.abs(objetivo - barra) < 0.01 }
  const porLado: number[] = []
  let resto = Math.round(lado * 100) / 100
  for (const d of [...disponibles].filter(x => x > 0).sort((a, b) => b - a)) {
    while (resto + 1e-9 >= d) { porLado.push(d); resto = Math.round((resto - d) * 100) / 100 }
  }
  const total = barra + 2 * porLado.reduce((t, d) => t + d, 0)
  return { porLado, total: Math.round(total * 100) / 100, exacto: resto < 0.01 }
}

const redondear = (kg: number, paso: number) => Math.round(kg / paso) * paso

/**
 * Series de aproximación hasta el peso de trabajo: barra sola, 40 %, 60 % y 80 %,
 * redondeadas a lo que se puede cargar. Con pesos chicos no hay rampa (no tiene
 * sentido aproximar a 25 kg).
 */
export function rampaCalentamiento(trabajo: number, barra = BARRA_DEFECTO, paso = 2.5): { kg: number; reps: number }[] {
  if (!(trabajo >= barra + 10)) return []
  const out: { kg: number; reps: number }[] = [{ kg: barra, reps: 10 }]
  for (const p of [{ pct: 0.4, reps: 8 }, { pct: 0.6, reps: 5 }, { pct: 0.8, reps: 3 }]) {
    const kg = Math.max(barra, redondear(trabajo * p.pct, paso))
    if (kg > out[out.length - 1].kg && kg < trabajo) out.push({ kg, reps: p.reps })
  }
  return out
}
