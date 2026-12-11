// ─── Lo que se guarda de un análisis ────────────────────────────────────────
// El video nunca sale del celular. Se guardan los números (columnas para el
// historial) y el esqueleto compactado: 9 articulaciones × (x, y) por cuadro,
// normalizados a enteros 0–1000. Un clip de 20 s a 30 fps son ~40 KB. Con eso
// el modo repetición vuelve a dibujar el esqueleto y recalcula todo.
// Quién es el alumno no va acá: lo agrega el api.ts de cada app (Wellness y Liftonic).

import { z } from 'zod'
import { ARTICULACIONES, type Cuadro, type EjercicioId, type Lado, type Serie } from './tipos.ts'
import { EJERCICIOS } from './ejercicios.ts'
import type { Analisis } from './analisis.ts'

export const VERSION_TELEMETRIA = 1
const VALORES_POR_CUADRO = ARTICULACIONES.length * 2
/** 60 s a 60 fps: más que eso no es una serie. */
export const MAX_CUADROS = 3600

export interface Telemetria {
  v: number
  fps: number
  ancho: number
  alto: number
  lado: Lado
  puntos: number[]
  reps: { n: number; inicio: number; fin: number; puntaje: number; velMedia: number; velPico: number; perdidaPct: number; alturaSalto: number | null; fallas: string[] }[]
}

const r3 = (v: number) => Math.round(v * 1000) / 1000

export function compactarSerie(serie: Serie): number[] {
  const puntos: number[] = []
  for (const c of serie.cuadros) for (const a of ARTICULACIONES) {
    puntos.push(Math.round(c[a].x / serie.ancho * 1000), Math.round(c[a].y / serie.alto * 1000))
  }
  return puntos
}

export function serieDesdeTelemetria(t: Pick<Telemetria, 'fps' | 'ancho' | 'alto' | 'lado' | 'puntos'>): Serie {
  const cuadros: Cuadro[] = []
  for (let i = 0; i + VALORES_POR_CUADRO <= t.puntos.length; i += VALORES_POR_CUADRO) {
    const c = {} as Cuadro
    ARTICULACIONES.forEach((a, k) => { c[a] = { x: t.puntos[i + 2 * k] / 1000 * t.ancho, y: t.puntos[i + 2 * k + 1] / 1000 * t.alto } })
    cuadros.push(c)
  }
  return { fps: t.fps, ancho: t.ancho, alto: t.alto, lado: t.lado, cuadros }
}

export const guardadoSchema = z.object({
  ejercicio: z.string().refine(id => Object.hasOwn(EJERCICIOS, id), 'Ejercicio desconocido'),
  duracion_ms: z.number().int().min(0).max(600_000),
  fps: z.number().min(5).max(240),
  total_frames: z.number().int().min(1).max(MAX_CUADROS),
  calibracion: z.enum(['estatura', 'referencia']),
  px_por_metro: z.number().positive().max(100_000),
  estatura_cm: z.number().min(100).max(250).nullable(),
  carga_kg: z.number().min(0).max(1000).nullable(),
  total_reps: z.number().int().min(0).max(100),
  puntaje: z.number().int().min(0).max(100).nullable(),
  vel_pico_rep1: z.number().min(0).max(20).nullable(),
  vel_pico_ultima: z.number().min(0).max(20).nullable(),
  perdida_vel_pct: z.number().min(0).max(100).nullable(),
  vel_media: z.number().min(0).max(20).nullable(),
  altura_salto_cm: z.number().min(0).max(200).nullable(),
  indicacion: z.string().max(400),
  telemetria: z.object({
    v: z.literal(VERSION_TELEMETRIA),
    fps: z.number().min(5).max(240),
    ancho: z.number().int().positive().max(10_000),
    alto: z.number().int().positive().max(10_000),
    lado: z.enum(['izq', 'der']),
    puntos: z.array(z.number().int().min(-1000).max(2000)).max(MAX_CUADROS * VALORES_POR_CUADRO)
      .refine(p => p.length % VALORES_POR_CUADRO === 0, 'Esqueleto incompleto'),
    reps: z.array(z.object({
      n: z.number().int(), inicio: z.number().int(), fin: z.number().int(), puntaje: z.number(),
      velMedia: z.number(), velPico: z.number(), perdidaPct: z.number(), alturaSalto: z.number().nullable(),
      fallas: z.array(z.string().max(60)).max(20),
    })).max(100),
  }),
})
export type Guardado = z.infer<typeof guardadoSchema>

export function armarGuardado(a: Analisis, extra: {
  duracionMs: number; calibracion: 'estatura' | 'referencia'; estaturaCm: number | null; cargaKg: number | null
}): Guardado {
  const { serie, resumen, reps } = a
  const nul = (v: number | null) => v == null || !Number.isFinite(v) ? null : r3(v)
  return {
    ejercicio: a.def.id,
    duracion_ms: Math.round(extra.duracionMs),
    fps: r3(serie.fps),
    total_frames: serie.cuadros.length,
    calibracion: extra.calibracion,
    px_por_metro: r3(a.ppm),
    estatura_cm: extra.estaturaCm,
    carga_kg: extra.cargaKg,
    total_reps: resumen.totalReps,
    puntaje: resumen.puntaje,
    vel_pico_rep1: nul(resumen.velPicoRep1),
    vel_pico_ultima: nul(resumen.velPicoUltima),
    perdida_vel_pct: nul(resumen.perdidaUltima),
    vel_media: nul(resumen.velMedia),
    altura_salto_cm: resumen.mejorSalto == null ? null : Math.round(resumen.mejorSalto * 1000) / 10,
    indicacion: resumen.consejo.slice(0, 400),
    telemetria: {
      v: VERSION_TELEMETRIA, fps: serie.fps, ancho: Math.round(serie.ancho), alto: Math.round(serie.alto), lado: serie.lado,
      puntos: compactarSerie(serie),
      reps: reps.map(r => ({
        n: r.n, inicio: r.inicio, fin: r.fin, puntaje: r.puntaje, velMedia: r3(r.velMedia), velPico: r3(r.velPico),
        perdidaPct: r.perdidaPct, alturaSalto: r.salto ? r3(r.salto.altura) : null,
        fallas: r.checks.filter(c => c.estado !== 'ok').map(c => c.id),
      })),
    },
  }
}

export const nombreEjercicio = (id: string) => EJERCICIOS[id as EjercicioId]?.nombre ?? id
