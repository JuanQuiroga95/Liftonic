// ─── Qué pide cada tipo de bloque ────────────────────────────────────────────
//
// Antes todos los bloques mostraban lo mismo (rondas, trabajo, pausa) y un
// bloque de fuerza quedaba con carteles de circuito arriba y series abajo: el
// cliente no sabía qué mirar. Ahora el tipo decide qué se carga:
//
//   · series     → fuerza, entrada en calor, movilidad, cardio, vuelta a la calma:
//                  nada en el bloque, series y reps en cada ejercicio.
//   · vueltas    → circuito por repeticiones: cuántas vueltas y cuánto se
//                  descansa entre vuelta y vuelta; reps en cada ejercicio.
//   · intervalos → HIIT/Tabata y circuito por tiempo, como Timer Plus: trabajo,
//                  descanso, rondas por ciclo, ciclos y descanso entre ciclos.
//   · emom       → cada X segundos arranca un ejercicio, durante N intervalos.
//   · amrap      → todas las vueltas posibles en X minutos.
//
// Los campos del bloque se reusan para no tocar más la base:
//   rondas      = rondas por ciclo (intervalos) · intervalos (emom)
//   trabajo_seg = trabajo (intervalos) · largo del intervalo (emom) · tiempo total (amrap)
//   pausa_seg   = descanso entre rondas (intervalos)
//   ciclos / descanso_ciclos_seg = vueltas y su descanso (intervalos, vueltas)

import type { BloquePlan } from './sesiones.ts'

export type ModoBloque = 'series' | 'vueltas' | 'intervalos' | 'emom' | 'amrap'

export const ETIQUETA_BLOQUE: Record<BloquePlan['tipo'], string> = {
  entrada_calor: 'ENTRADA EN CALOR',
  fuerza: 'FUERZA',
  circuito: 'CIRCUITO',
  emom: 'EMOM',
  amrap: 'AMRAP',
  hiit: 'HIIT / TABATA',
  cardio: 'CARDIO',
  movilidad: 'MOVILIDAD',
  vuelta_calma: 'VUELTA A LA CALMA',
}

/** Cuenta atrás antes de arrancar un bloque con timer, como el «Prepárate» de Timer Plus. */
export const PREPARACION_SEG = 10

type Tiempos = Pick<BloquePlan, 'tipo' | 'rondas' | 'trabajo_seg' | 'pausa_seg'> & { ciclos?: number | null; descanso_ciclos_seg?: number | null }

export function modoBloque(b: Pick<BloquePlan, 'tipo' | 'trabajo_seg'>): ModoBloque {
  switch (b.tipo) {
    case 'hiit': return 'intervalos'
    case 'emom': return 'emom'
    case 'amrap': return 'amrap'
    case 'cardio':
    case 'entrada_calor':
    case 'vuelta_calma': return b.trabajo_seg ? 'intervalos' : 'series'
    // El circuito puede ir por tiempo (25"/20") o por repeticiones: lo decide si tiene trabajo.
    case 'circuito': return b.trabajo_seg ? 'intervalos' : 'vueltas'
    default: return 'series'
  }
}

/** Lo que trae cada tipo al elegirlo, para que el profe solo retoque. */
export function valoresPorTipo(tipo: BloquePlan['tipo'], ejercicios = 0): Required<Omit<Tiempos, 'tipo'>> {
  const n = Math.max(1, ejercicios)
  switch (tipo) {
    case 'hiit': return { rondas: 8, trabajo_seg: 20, pausa_seg: 10, ciclos: 1, descanso_ciclos_seg: 60 }
    case 'circuito': return { rondas: n, trabajo_seg: null, pausa_seg: null, ciclos: 3, descanso_ciclos_seg: 60 }
    case 'emom': return { rondas: 10, trabajo_seg: 60, pausa_seg: null, ciclos: null, descanso_ciclos_seg: null }
    case 'amrap': return { rondas: 1, trabajo_seg: 600, pausa_seg: null, ciclos: null, descanso_ciclos_seg: null }
    default: return { rondas: 1, trabajo_seg: null, pausa_seg: null, ciclos: null, descanso_ciclos_seg: null }
  }
}

/** Atajos de intervalos conocidos. Tabata es 20/10 × 8; el resto, combinaciones de uso diario. */
export const ATAJOS_INTERVALOS: { nombre: string; trabajo: number; pausa: number; rondas?: number }[] = [
  { nombre: 'Tabata 20/10', trabajo: 20, pausa: 10, rondas: 8 },
  { nombre: '20/20', trabajo: 20, pausa: 20 },
  { nombre: '30/30', trabajo: 30, pausa: 30 },
  { nombre: '40/20', trabajo: 40, pausa: 20 },
  { nombre: '45/15', trabajo: 45, pausa: 15 },
]

const num = (v: number | null | undefined) => Math.max(0, Number(v) || 0)
const ciclosDe = (b: Tiempos) => Math.max(1, Number(b.ciclos) || 1)
const rondasDe = (b: Tiempos) => Math.max(1, Number(b.rondas) || 1)

/**
 * Duración del bloque en segundos, sin la preparación. Cuenta como Timer Plus:
 * la última ronda de cada ciclo no lleva su descanso (lo reemplaza el descanso
 * entre ciclos) y el último ciclo no descansa. 25"/20" × 4 rondas × 4 ciclos
 * con 1' entre ciclos = 13:40, y con los 10" de preparación, 13:50.
 * Null si el bloque no va por tiempo.
 */
export function duracionBloqueSeg(b: Tiempos): number | null {
  const modo = modoBloque(b)
  if (modo === 'intervalos') {
    const rondas = rondasDe(b), ciclos = ciclosDe(b)
    const ciclo = rondas * num(b.trabajo_seg) + (rondas - 1) * num(b.pausa_seg)
    return ciclos * ciclo + (ciclos - 1) * num(b.descanso_ciclos_seg)
  }
  if (modo === 'emom') return rondasDe(b) * (num(b.trabajo_seg) || 60)
  if (modo === 'amrap') return num(b.trabajo_seg) || null
  return null
}

export const mmss = (seg: number) => { const s = Math.max(0, Math.round(seg)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** Una línea para el cliente: «20" trabajo / 10" descanso · 8 rondas · 3:50 en total». */
export function resumenBloque(b: Tiempos): string {
  const modo = modoBloque(b), dur = duracionBloqueSeg(b), ciclos = ciclosDe(b)
  if (modo === 'intervalos') {
    return [
      `${num(b.trabajo_seg)}" trabajo / ${num(b.pausa_seg)}" descanso`,
      `${rondasDe(b)} rondas`,
      ciclos > 1 ? `${ciclos} ciclos (${mmss(num(b.descanso_ciclos_seg))} entre ciclos)` : '',
      dur ? `${mmss(dur)} en total` : '',
    ].filter(Boolean).join(' · ')
  }
  if (modo === 'emom') return `Cada ${mmss(num(b.trabajo_seg) || 60)} arranca un ejercicio · ${rondasDe(b)} intervalos · ${mmss(dur || 0)} en total`
  if (modo === 'amrap') return `Todas las vueltas que puedas en ${mmss(dur || 0)}`
  if (modo === 'vueltas') return `${ciclos} vuelta${ciclos === 1 ? '' : 's'}${num(b.descanso_ciclos_seg) ? ` · ${mmss(num(b.descanso_ciclos_seg))} de descanso entre vueltas` : ''}`
  return ''
}

export type FaseTimer = {
  fase: 'preparacion' | 'trabajo' | 'descanso' | 'descanso_ciclo'
  seg: number
  /** Qué ejercicio toca (o el próximo, en un descanso). */
  ejercicio?: string
  ronda?: number
  ciclo?: number
}

/**
 * La secuencia que recorre el timer del cliente. En intervalos y EMOM los
 * ejercicios rotan: con 4 ejercicios y 8 rondas, cada uno sale dos veces.
 * Vacía si el bloque no va por tiempo.
 */
export function fasesTimer(b: Tiempos, ejercicios: string[]): FaseTimer[] {
  const modo = modoBloque(b)
  const ej = (i: number) => ejercicios.length ? ejercicios[i % ejercicios.length] : undefined
  const fases: FaseTimer[] = []
  if (modo === 'intervalos') {
    const rondas = rondasDe(b), ciclos = ciclosDe(b)
    for (let c = 1; c <= ciclos; c++) {
      for (let r = 1; r <= rondas; r++) {
        if (num(b.trabajo_seg)) fases.push({ fase: 'trabajo', seg: num(b.trabajo_seg), ejercicio: ej(r - 1), ronda: r, ciclo: c })
        if (r < rondas && num(b.pausa_seg)) fases.push({ fase: 'descanso', seg: num(b.pausa_seg), ejercicio: ej(r), ronda: r, ciclo: c })
      }
      if (c < ciclos && num(b.descanso_ciclos_seg)) fases.push({ fase: 'descanso_ciclo', seg: num(b.descanso_ciclos_seg), ejercicio: ej(0), ciclo: c })
    }
  } else if (modo === 'emom') {
    const n = rondasDe(b)
    for (let r = 1; r <= n; r++) fases.push({ fase: 'trabajo', seg: num(b.trabajo_seg) || 60, ejercicio: ej(r - 1), ronda: r })
  } else if (modo === 'amrap' && num(b.trabajo_seg)) {
    fases.push({ fase: 'trabajo', seg: num(b.trabajo_seg), ejercicio: ejercicios.join(' → ') || undefined })
  }
  if (!fases.length) return []
  return [{ fase: 'preparacion', seg: PREPARACION_SEG, ejercicio: fases[0].ejercicio }, ...fases]
}

/** Dónde va el timer a tantos segundos del play. Null cuando ya terminó. */
export function faseEn(fases: FaseTimer[], transcurridoSeg: number): { i: number; restante: number } | null {
  let t = transcurridoSeg
  for (let i = 0; i < fases.length; i++) {
    if (t < fases[i].seg) return { i, restante: fases[i].seg - t }
    t -= fases[i].seg
  }
  return null
}
