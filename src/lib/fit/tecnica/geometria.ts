// ─── Geometría 2D sobre los puntos del cuerpo ───────────────────────────────
// Ángulos en grados. La y de la imagen crece hacia abajo.

import type { Punto } from './tipos.ts'

export const distancia = (a: Punto, b: Punto) => Math.hypot(a.x - b.x, a.y - b.y)

export const puntoMedio = (a: Punto, b: Punto): Punto => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/** Ángulo en `b` formado por a-b-c, entre 0° y 180° (180° = extendido). */
export function angulo(a: Punto, b: Punto, c: Punto): number {
  const ang = Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x)
  let grados = Math.abs(ang * 180 / Math.PI)
  if (grados > 180) grados = 360 - grados
  return grados
}

/** Inclinación del segmento respecto de la vertical, sin signo: 0° = vertical, 90° = horizontal. */
export function inclinacion(a: Punto, b: Punto): number {
  return Math.atan2(Math.abs(b.x - a.x), Math.abs(a.y - b.y)) * 180 / Math.PI
}

/**
 * Inclinación con signo de abajo→arriba: positiva si `arriba` queda hacia
 * adelante de `abajo` (adelante = +1 si la persona mira a la derecha de la imagen).
 */
export function inclinacionConSigno(abajo: Punto, arriba: Punto, adelante: number): number {
  return Math.atan2((arriba.x - abajo.x) * adelante, abajo.y - arriba.y) * 180 / Math.PI
}

export function mediana(valores: number[]): number {
  const v = valores.filter(Number.isFinite).sort((a, b) => a - b)
  if (!v.length) return NaN
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

export function percentil(valores: number[], q: number): number {
  const v = valores.filter(Number.isFinite).sort((a, b) => a - b)
  if (!v.length) return NaN
  return v[Math.min(v.length - 1, Math.max(0, Math.round(q * (v.length - 1))))]
}

export function argMax(v: number[], desde = 0, hasta = v.length - 1): number {
  let k = desde
  for (let i = desde; i <= hasta; i++) if (v[i] > v[k]) k = i
  return k
}

export function argMin(v: number[], desde = 0, hasta = v.length - 1): number {
  let k = desde
  for (let i = desde; i <= hasta; i++) if (v[i] < v[k]) k = i
  return k
}

export const maxEn = (v: number[], desde: number, hasta: number) => v[argMax(v, desde, hasta)]
export const minEn = (v: number[], desde: number, hasta: number) => v[argMin(v, desde, hasta)]
