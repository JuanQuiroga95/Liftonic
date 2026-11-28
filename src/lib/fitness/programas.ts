import { z } from 'zod'
import { planSesionSchema, type PlanSesion, type SeriePlan } from './sesiones.ts'
import { addDays } from '../localDate.ts'
import type { MUSCULOS, PATRONES } from './validacion.ts'

// ─── Programas por fases (mesociclos) ─────────────────────────────────────────
//
// Un programa es una sucesión de fases (adaptación, hipertrofia, fuerza…). Cada
// fase dura N semanas y tiene sus sesiones de la semana (qué día, qué sesión).
// Al asignarlo a un cliente se expande a sesiones concretas en el calendario, con
// la progresión de carga semana a semana y, si se pidió, una semana de descarga
// al final de la fase. En readaptación, cada fase tiene criterios para avanzar:
// se cargan las sesiones de la fase actual y la siguiente sale al cumplirlos.

export const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const
export const COLORES_FASE = ['#60a5fa', '#22c55e', '#f59e0b', '#ef4444', '#a78bfa', '#14b8a6', '#ec4899', '#eab308'] as const

const diaSchema = z.object({ dia: z.number().int().min(0).max(6), plan: planSesionSchema })
export const faseSchema = z.object({
  nombre: z.string().trim().min(1).max(60),
  objetivo: z.string().trim().max(300).default(''),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).default('#60a5fa'),
  semanas: z.number().int().min(1).max(16),
  dias: z.array(diaSchema).min(1).max(7),
  /** Cuánto sube la carga (kg y %1RM) cada semana, en %. Puede ser 0 o negativo. */
  progresion_pct: z.number().min(-10).max(15).default(0),
  /** La última semana de la fase es de descarga: -15 % de carga y una serie menos. */
  descarga: z.boolean().default(false),
  /** Readaptación: qué tiene que cumplir para pasar a la fase siguiente. */
  criterios: z.array(z.string().trim().min(1).max(160)).max(10).default([]),
}).refine(f => new Set(f.dias.map(d => d.dia)).size === f.dias.length, 'Dos sesiones el mismo día en una fase')
export type Fase = z.infer<typeof faseSchema>

export const programaSchema = z.object({
  nombre: z.string().trim().min(2).max(150),
  objetivo: z.string().trim().max(1000).default(''),
  tipo: z.enum(['entrenamiento', 'readaptacion']).default('entrenamiento'),
  fases: z.array(faseSchema).min(1).max(8),
})
export type Programa = z.infer<typeof programaSchema>

export const semanasTotales = (fases: Pick<Fase, 'semanas'>[]) => fases.reduce((s, f) => s + f.semanas, 0)
const redondearKg = (kg: number) => Math.round(kg * 2) / 2

/** La carga de una semana de la fase: progresión compuesta y, en la última, la descarga. */
export function factorSemana(f: Pick<Fase, 'progresion_pct' | 'descarga' | 'semanas'>, semana: number): { factor: number; descarga: boolean } {
  const descarga = f.descarga && f.semanas > 1 && semana === f.semanas - 1
  const base = Math.pow(1 + f.progresion_pct / 100, descarga ? semana - 1 : semana)
  return { factor: descarga ? base * 0.85 : base, descarga }
}

/** El plan de una semana: kg y %1RM escalados; en descarga, una serie menos por ejercicio. */
export function aplicarSemana(plan: PlanSesion, factor: number, descarga: boolean, sufijo: string): PlanSesion {
  const escalar = (s: SeriePlan): SeriePlan => ({
    ...s,
    kg_obj: s.kg_obj ? redondearKg(s.kg_obj * factor) : s.kg_obj,
    pct_1rm: s.pct_1rm ? Math.min(150, Math.round(s.pct_1rm * factor)) : s.pct_1rm,
  })
  return {
    ...plan,
    titulo: `${plan.titulo} · ${sufijo}`.slice(0, 150),
    bloques: plan.bloques.map(b => ({ ...b, ejercicios: b.ejercicios.map(e => {
      const series = descarga && e.series.length > 1 ? e.series.slice(0, -1) : e.series
      return { ...e, series: series.map(escalar) }
    }) })),
  }
}

export type SesionExpandida = { fecha: string; plan: PlanSesion; fase: number; semana: number }
/**
 * Las sesiones concretas desde `inicio` (el lunes en que arranca `desdeFase`).
 * Cada fase sigue a la anterior; `hastaFase` corta (readaptación: una sola fase).
 */
export function expandirFases(fases: Fase[], inicio: string, desdeFase = 0, hastaFase = fases.length - 1): SesionExpandida[] {
  const out: SesionExpandida[] = []
  let semanaCorrida = 0
  for (let i = desdeFase; i <= Math.min(hastaFase, fases.length - 1); i++) {
    const f = fases[i]
    for (let w = 0; w < f.semanas; w++) {
      const { factor, descarga } = factorSemana(f, w)
      for (const d of [...f.dias].sort((a, b) => a.dia - b.dia)) {
        out.push({
          fecha: addDays(inicio, (semanaCorrida + w) * 7 + d.dia),
          plan: aplicarSemana(d.plan, factor, descarga, `${f.nombre} S${w + 1}${descarga ? ' (descarga)' : ''}`),
          fase: i, semana: w,
        })
      }
    }
    semanaCorrida += f.semanas
  }
  return out
}

/** La curva del programa semana a semana: volumen (series×reps, % del máximo) e intensidad (carga relativa). */
export function curvaPeriodizacion(fases: Fase[]): { semana: number; fase: string; color: string; volumen: number; intensidad: number; descarga: boolean }[] {
  const reps = (r: string) => { const [a, b] = r.split('-').map(Number); return b ? (a + b) / 2 : a }
  const filas: { semana: number; fase: string; color: string; vol: number; intensidad: number; descarga: boolean }[] = []
  let n = 0
  for (const f of fases) for (let w = 0; w < f.semanas; w++) {
    const { factor, descarga } = factorSemana(f, w)
    const vol = f.dias.reduce((s, d) => s + d.plan.bloques.reduce((sb, b) => sb + b.ejercicios.reduce((se, e) => {
      const series = descarga && e.series.length > 1 ? e.series.length - 1 : e.series.length
      return se + series * (reps(e.series[0]?.reps_obj || '8') || 8) * Math.max(1, b.rondas)
    }, 0), 0), 0)
    filas.push({ semana: ++n, fase: f.nombre, color: f.color, vol, intensidad: Math.round(factor * 100), descarga })
  }
  const max = Math.max(1, ...filas.map(f => f.vol))
  return filas.map(({ vol, ...f }) => ({ ...f, volumen: Math.round(vol / max * 100) }))
}

// ─── Programas listos por objetivo ────────────────────────────────────────────
// Se definen con el NOMBRE de cada ejercicio; al copiarlos, cada nombre se busca
// en la biblioteca del profe (base o propia) y, si no está, se crea como
// ejercicio propio del profe con su grupo y patrón. Así el programa sale completo.

type Musculo = typeof MUSCULOS[number]
type Patron = typeof PATRONES[number]
export type EjercicioBase = { nombre: string; grupo: Musculo; patron: Patron; series: number; reps: string; descanso: number; rir?: number }
export type SesionBase = { titulo: string; objetivo: string; ejercicios: EjercicioBase[] }
export type FaseBase = Omit<Fase, 'dias'> & { dias: { dia: number; sesion: SesionBase }[] }
export type ProgramaBase = { clave: string; nombre: string; objetivo: string; tipo: 'entrenamiento' | 'readaptacion'; nivel: string; icono: string; fases: FaseBase[] }

const E = (nombre: string, grupo: Musculo, patron: Patron, series: number, reps: string, descanso = 90, rir?: number): EjercicioBase => ({ nombre, grupo, patron, series, reps, descanso, rir })
const S = (titulo: string, objetivo: string, ejercicios: EjercicioBase[]): SesionBase => ({ titulo, objetivo, ejercicios })
const fase = (nombre: string, semanas: number, color: string, objetivo: string, dias: { dia: number; sesion: SesionBase }[], extra: Partial<Omit<Fase, 'dias'>> = {}): FaseBase =>
  ({ nombre, semanas, color, objetivo, dias, progresion_pct: 0, descarga: false, criterios: [], ...extra })

const FB_A = S('Full body A', 'Patrones básicos con técnica', [E('Sentadilla goblet', 'Cuádriceps', 'sentadilla', 3, '10-12', 90, 3), E('Press de pecho con mancuernas', 'Pecho', 'empuje', 3, '10-12', 90, 3), E('Remo con mancuerna', 'Espalda', 'tirón', 3, '10-12', 75, 3), E('Puente de Glúteos', 'Glúteos', 'bisagra', 3, '12-15', 60, 3), E('Plancha', 'Abdominales', 'estabilización', 3, '30', 45)])
const FB_B = S('Full body B', 'Patrones básicos con técnica', [E('Peso muerto rumano con mancuernas', 'Isquiotibiales', 'bisagra', 3, '10-12', 90, 3), E('Press militar con mancuernas', 'Deltoides', 'empuje', 3, '10-12', 90, 3), E('Jalón al pecho', 'Espalda', 'tirón', 3, '10-12', 75, 3), E('Zancadas', 'Cuádriceps', 'zancada', 3, '10', 75, 3), E('Pallof press', 'Abdominales', 'rotación', 3, '12', 45)])
const PUSH = S('Push', 'Pecho, hombro y tríceps', [E('Press banca', 'Pecho', 'empuje', 4, '6-8', 150, 2), E('Press inclinado con mancuernas', 'Pecho', 'empuje', 3, '8-10', 120, 2), E('Press militar', 'Deltoides', 'empuje', 3, '8-10', 120, 2), E('Vuelos laterales', 'Deltoides', 'otro', 3, '12-15', 60, 1), E('Extensión de tríceps en polea', 'Tríceps', 'empuje', 3, '10-12', 60, 1)])
const PULL = S('Pull', 'Espalda y bíceps', [E('Dominadas', 'Espalda', 'tirón', 4, '6-8', 150, 2), E('Remo con barra', 'Espalda', 'tirón', 3, '8-10', 120, 2), E('Jalón al pecho', 'Espalda', 'tirón', 3, '10-12', 90, 2), E('Face pull', 'Deltoides', 'tirón', 3, '12-15', 60, 1), E('Curl de bíceps con mancuernas', 'Bíceps', 'tirón', 3, '10-12', 60, 1)])
const LEGS = S('Legs', 'Piernas completas', [E('Sentadilla con barra', 'Cuádriceps', 'sentadilla', 4, '6-8', 180, 2), E('Peso Muerto  (Rumano con barra)', 'Isquiotibiales', 'bisagra', 3, '8-10', 150, 2), E('Prensa', 'Cuádriceps', 'sentadilla', 3, '10-12', 120, 2), E('Camilla femorales', 'Isquiotibiales', 'bisagra', 3, '10-12', 75, 1), E('Gemelos de pie', 'Gemelos', 'otro', 4, '12-15', 60, 1)])
const F5A = S('Fuerza A', '5×5 pesado', [E('Sentadilla con barra', 'Cuádriceps', 'sentadilla', 5, '5', 180, 2), E('Press banca', 'Pecho', 'empuje', 5, '5', 180, 2), E('Remo con barra', 'Espalda', 'tirón', 5, '5', 150, 2)])
const F5B = S('Fuerza B', '5×5 pesado', [E('Sentadilla con barra', 'Cuádriceps', 'sentadilla', 5, '5', 180, 2), E('Press militar', 'Deltoides', 'empuje', 5, '5', 180, 2), E('Peso Muerto Con Barra', 'Isquiotibiales', 'bisagra', 1, '5', 240, 2)])
const GL1 = S('Glúteo + femoral', 'Cadena posterior', [E('Hip Thrust', 'Glúteos', 'bisagra', 4, '8-10', 120, 2), E('Peso muerto rumano con mancuernas', 'Isquiotibiales', 'bisagra', 3, '10-12', 90, 2), E('Búlgaras', 'Glúteos', 'zancada', 3, '10', 90, 2), E('Abducción en máquina', 'Glúteos', 'otro', 3, '15-20', 60, 1), E('Camilla femorales', 'Isquiotibiales', 'bisagra', 3, '12', 60, 1)])
const GL2 = S('Glúteo + cuádriceps', 'Cadena anterior y glúteo', [E('Sentadilla con barra', 'Cuádriceps', 'sentadilla', 4, '8', 150, 2), E('Prensa', 'Cuádriceps', 'sentadilla', 3, '10-12', 120, 2), E('Step up', 'Glúteos', 'zancada', 3, '10', 75, 2), E('Puente de Glúteos', 'Glúteos', 'bisagra', 3, '15', 60, 1), E('Sillón de cuádriceps', 'Cuádriceps', 'otro', 3, '12-15', 60, 1)])
const SUP = S('Tren superior', 'Empuje y tirón', [E('Jalón al pecho', 'Espalda', 'tirón', 3, '10-12', 90, 2), E('Press de pecho con mancuernas', 'Pecho', 'empuje', 3, '10-12', 90, 2), E('Remo con mancuerna', 'Espalda', 'tirón', 3, '10-12', 75, 2), E('Vuelos laterales', 'Deltoides', 'otro', 3, '12-15', 60, 1), E('Plancha', 'Abdominales', 'estabilización', 3, '40', 45)])
const RD1 = S('Control y activación', 'Sin dolor, rango y activación', [E('Isométrico de cuádriceps', 'Cuádriceps', 'estabilización', 4, '10', 45), E('Puente de Glúteos', 'Glúteos', 'bisagra', 3, '12', 60), E('Elevación de pierna recta', 'Cuádriceps', 'otro', 3, '12', 45), E('Bicicleta fija suave', 'Cuerpo completo', 'locomoción', 1, '15', 0)])
const RD2 = S('Fuerza de base', 'Fuerza sin dolor', [E('Sentadilla a cajón', 'Cuádriceps', 'sentadilla', 4, '8-10', 90, 3), E('Sillón de cuádriceps', 'Cuádriceps', 'otro', 3, '10-12', 75, 3), E('Peso muerto rumano con mancuernas', 'Isquiotibiales', 'bisagra', 3, '10', 90, 3), E('Step up', 'Glúteos', 'zancada', 3, '8', 75, 3), E('Gemelos de pie', 'Gemelos', 'otro', 3, '15', 45)])
const RD3 = S('Potencia y control', 'Velocidad y aterrizajes', [E('Sentadilla goblet', 'Cuádriceps', 'sentadilla', 4, '6', 120, 2), E('Salto al cajón', 'Cuádriceps', 'locomoción', 4, '5', 90), E('Zancadas', 'Cuádriceps', 'zancada', 3, '8', 90, 2), E('Saltos laterales', 'Cuerpo completo', 'locomoción', 3, '10', 60)])
const RD4 = S('Vuelta al deporte', 'Cambios de dirección y carrera', [E('Trote progresivo', 'Cuerpo completo', 'locomoción', 1, '20', 0), E('Cambios de dirección', 'Cuerpo completo', 'locomoción', 4, '6', 90), E('Sentadilla con barra', 'Cuádriceps', 'sentadilla', 3, '6', 150, 2), E('Saltos laterales', 'Cuerpo completo', 'locomoción', 3, '12', 60)])

export const PROGRAMAS_BASE: ProgramaBase[] = [
  { clave: 'principiante-3', nombre: 'Principiante · Full body 3 días', objetivo: 'Aprender los patrones básicos y ganar fuerza general.', tipo: 'entrenamiento', nivel: 'Principiante', icono: '🌱', fases: [
    fase('Adaptación', 4, '#60a5fa', 'Técnica y tolerancia al volumen', [{ dia: 0, sesion: FB_A }, { dia: 2, sesion: FB_B }, { dia: 4, sesion: FB_A }], { progresion_pct: 2.5 }),
    fase('Progresión', 4, '#22c55e', 'Subir cargas de a poco', [{ dia: 0, sesion: FB_B }, { dia: 2, sesion: FB_A }, { dia: 4, sesion: FB_B }], { progresion_pct: 2.5, descarga: true }),
  ] },
  { clave: 'gluteos-4', nombre: 'Glúteos · 4 días', objetivo: 'Foco en glúteos y piernas, con tren superior de mantenimiento.', tipo: 'entrenamiento', nivel: 'Intermedio', icono: '🍑', fases: [
    fase('Base', 4, '#ec4899', 'Volumen moderado y técnica', [{ dia: 0, sesion: GL1 }, { dia: 1, sesion: SUP }, { dia: 3, sesion: GL2 }, { dia: 4, sesion: SUP }], { progresion_pct: 2.5 }),
    fase('Intensificación', 4, '#ef4444', 'Más carga, mismo volumen', [{ dia: 0, sesion: GL1 }, { dia: 1, sesion: SUP }, { dia: 3, sesion: GL2 }, { dia: 4, sesion: SUP }], { progresion_pct: 3, descarga: true }),
  ] },
  { clave: 'fuerza-5x5', nombre: 'Fuerza 5×5', objetivo: 'Fuerza en los básicos con progresión lineal.', tipo: 'entrenamiento', nivel: 'Intermedio', icono: '🏋️', fases: [
    fase('Progresión lineal', 8, '#f59e0b', '5×5 subiendo carga cada semana', [{ dia: 0, sesion: F5A }, { dia: 2, sesion: F5B }, { dia: 4, sesion: F5A }], { progresion_pct: 2.5, descarga: true }),
  ] },
  { clave: 'ppl-6', nombre: 'Hipertrofia · Push/Pull/Legs 6 días', objetivo: 'Masa muscular con alta frecuencia.', tipo: 'entrenamiento', nivel: 'Avanzado', icono: '💪', fases: [
    fase('Acumulación', 4, '#a78bfa', 'Volumen alto, RIR 2', [{ dia: 0, sesion: PUSH }, { dia: 1, sesion: PULL }, { dia: 2, sesion: LEGS }, { dia: 3, sesion: PUSH }, { dia: 4, sesion: PULL }, { dia: 5, sesion: LEGS }], { progresion_pct: 2 }),
    fase('Intensificación', 3, '#ef4444', 'Más carga, descarga al final', [{ dia: 0, sesion: PUSH }, { dia: 1, sesion: PULL }, { dia: 2, sesion: LEGS }, { dia: 3, sesion: PUSH }, { dia: 4, sesion: PULL }, { dia: 5, sesion: LEGS }], { progresion_pct: 3, descarga: true }),
  ] },
  { clave: 'readaptacion-rodilla', nombre: 'Readaptación de rodilla', objetivo: 'Volver a entrenar y a competir después de una lesión de rodilla, por fases con criterios.', tipo: 'readaptacion', nivel: 'Readaptación', icono: '🦵', fases: [
    fase('Fase 1 · Control', 2, '#60a5fa', 'Bajar el dolor y recuperar la activación', [{ dia: 0, sesion: RD1 }, { dia: 2, sesion: RD1 }, { dia: 4, sesion: RD1 }], { criterios: ['Sin dolor en la vida diaria (≤ 2/10)', 'Extensión completa de rodilla', 'Sin derrame articular'] }),
    fase('Fase 2 · Fuerza', 3, '#22c55e', 'Fuerza de base sin dolor', [{ dia: 0, sesion: RD2 }, { dia: 2, sesion: RD2 }, { dia: 4, sesion: RD2 }], { progresion_pct: 3, criterios: ['Sentadilla a 90° sin dolor', 'Fuerza de cuádriceps ≥ 80 % de la pierna sana', 'Step down controlado'] }),
    fase('Fase 3 · Potencia', 3, '#f59e0b', 'Saltos y aterrizajes', [{ dia: 0, sesion: RD3 }, { dia: 2, sesion: RD3 }, { dia: 4, sesion: RD3 }], { progresion_pct: 2, criterios: ['Hop test ≥ 90 % de la pierna sana', 'Aterrizajes sin valgo', 'Sin dolor al día siguiente'] }),
    fase('Fase 4 · Vuelta al deporte', 2, '#ef4444', 'Carrera y cambios de dirección', [{ dia: 0, sesion: RD4 }, { dia: 2, sesion: RD4 }, { dia: 4, sesion: RD4 }], { criterios: ['Cambios de dirección a máxima velocidad sin dolor', 'Confianza para volver (autoevaluación ≥ 8/10)'] }),
  ] },
]

/** Una sesión base → plan de sesión, con los ids de ejercicio ya resueltos por nombre. */
export function planDesdeBase(s: SesionBase, idDe: (nombre: string) => number): PlanSesion {
  const fuerza = s.ejercicios.filter(e => e.patron !== 'locomoción')
  const otros = s.ejercicios.filter(e => e.patron === 'locomoción')
  const ej = (e: EjercicioBase) => ({
    ejercicio_id: idDe(e.nombre), nombre: e.nombre, video_url: null, video_tipo: null, superserie_grupo: '', descanso_seg: e.descanso, descanso_post_seg: null,
    tempo: '', notas_profe: '', series: Array.from({ length: e.series }, () => ({ tipo: 'efectiva' as const, reps_obj: e.reps, kg_obj: null, rir_obj: e.rir ?? null, rpe_obj: null, pct_1rm: null })),
  })
  const bloques = [
    ...(fuerza.length ? [{ tipo: 'fuerza' as const, nombre: '', rondas: 1, trabajo_seg: null, pausa_seg: null, ciclos: null, descanso_ciclos_seg: null, notas: '', ejercicios: fuerza.map(ej) }] : []),
    ...(otros.length ? [{ tipo: 'cardio' as const, nombre: '', rondas: 1, trabajo_seg: null, pausa_seg: null, ciclos: null, descanso_ciclos_seg: null, notas: '', ejercicios: otros.map(ej) }] : []),
  ]
  return { titulo: s.titulo, objetivo: s.objetivo, duracion_plan_min: null, bloques }
}
