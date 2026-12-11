// ─── Velocidad de la barra (VBT) ────────────────────────────────────────────
// Velocidad media concéntrica (VMC): recorrido / duración de la concéntrica.
// Velocidad media propulsiva (VMP): igual, pero cortando cuando la barra frena
// más rápido que la gravedad (aceleración < −9,81 m/s²), como define Sánchez-
// Medina: el tramo final en que la barra "sube sola" no cuenta como empuje.
// La pérdida de velocidad se mide sobre la VMC contra la repetición más rápida.

import type { Repeticion } from './tipos.ts'
import { derivar } from './suavizado.ts'

const G = 9.81

export interface MetricasVelocidad {
  velPico: number
  velMedia: number
  velPropulsiva: number
  tConcentrica: number
  tExcentrica: number
  recorrido: number
}

/**
 * @param altura altura de la barra en metros (positiva hacia arriba), cuadro a cuadro
 * @param vel velocidad vertical en m/s (positiva hacia arriba)
 * @param dir 1 si la concéntrica sube la barra, −1 si la baja (jalón al pecho)
 */
export function metricasVelocidad(altura: number[], vel: number[], rep: Repeticion, dir: 1 | -1, fps: number): MetricasVelocidad {
  const [ci, cf] = rep.concentrica
  const [ei, ef] = rep.excentrica
  const tConcentrica = Math.max(1, cf - ci) / fps
  const tExcentrica = Math.max(1, ef - ei) / fps
  const recorrido = Math.max(0, dir * (altura[cf] - altura[ci]))
  const tramo = vel.slice(ci, cf + 1).map(v => dir * v)
  const velPico = Math.max(0, ...tramo)
  const velMedia = recorrido / tConcentrica
  // Fin de la fase propulsiva: solo tiene sentido cuando se empuja contra la gravedad.
  let finPropulsivo = cf
  if (dir === 1 && tramo.length > 2) {
    const acel = derivar(tramo, fps)
    const pico = tramo.indexOf(velPico)
    const corte = acel.findIndex((a, i) => i > pico && a < -G)
    if (corte > 0) finPropulsivo = ci + corte
  }
  const tProp = Math.max(1, finPropulsivo - ci) / fps
  const velPropulsiva = Math.max(0, dir * (altura[finPropulsivo] - altura[ci])) / tProp
  return { velPico, velMedia, velPropulsiva, tConcentrica, tExcentrica, recorrido }
}

/** Índice de la repetición de referencia: la de mayor valor (la más rápida, o el salto más alto). */
export function indiceReferencia(valores: number[]): number {
  let k = 0
  valores.forEach((v, i) => { if (v > valores[k]) k = i })
  return k
}

/** Pérdida porcentual de cada valor contra la referencia (0 o positiva, con un decimal). */
export function perdidas(valores: number[]): number[] {
  if (!valores.length) return []
  const ref = valores[indiceReferencia(valores)]
  return valores.map(v => ref > 0 ? Math.max(0, Math.round((ref - v) / ref * 1000) / 10) : 0)
}

/** Zona de fatiga según la pérdida de velocidad dentro de la serie. */
export function zonaFatiga(perdidaPct: number): { nombre: string; nivel: 'baja' | 'moderada' | 'alta' | 'muy_alta' } {
  if (perdidaPct < 10) return { nombre: 'Fatiga baja', nivel: 'baja' }
  if (perdidaPct < 20) return { nombre: 'Fatiga moderada', nivel: 'moderada' }
  if (perdidaPct < 30) return { nombre: 'Fatiga alta', nivel: 'alta' }
  return { nombre: 'Fatiga muy alta', nivel: 'muy_alta' }
}

/** Salto a partir del tiempo de vuelo: h = g·t²/8 y velocidad de despegue = g·t/2. */
export function saltoPorVuelo(tVuelo: number): { altura: number; velDespegue: number } {
  return { altura: G * tVuelo * tVuelo / 8, velDespegue: G * tVuelo / 2 }
}
