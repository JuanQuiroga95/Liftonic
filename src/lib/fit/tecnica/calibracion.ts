// ─── Píxeles a metros ───────────────────────────────────────────────────────
// Dos maneras:
//  · Por estatura: pierna + muslo + tronco (tobillo→rodilla→cadera→hombro)
//    miden en promedio el 77,9 % de la estatura (Drillis y Contini). Se usa
//    la suma de segmentos, no la altura de la persona en la imagen, porque los
//    segmentos miden lo mismo aunque esté agachada o acostada en el banco.
//    Cada segmento se toma en su percentil 90 del clip: si el cuerpo gira un
//    poco, en 2D el segmento se ve más corto, nunca más largo.
//  · Por referencia: una distancia conocida marcada sobre la imagen (el disco
//    olímpico mide 45 cm de diámetro). Es la más precisa.

import { distancia, percentil } from './geometria.ts'
import type { Punto, Serie } from './tipos.ts'

export const PROPORCION_PIERNA_TRONCO = 0.779
export const DIAMETRO_DISCO_M = 0.45

export function pxPorMetroPorEstatura(serie: Serie, estaturaM: number): number | null {
  if (!(estaturaM > 1 && estaturaM < 2.5) || !serie.cuadros.length) return null
  const seg = (a: 'tobillo' | 'rodilla' | 'cadera', b: 'rodilla' | 'cadera' | 'hombro') =>
    percentil(serie.cuadros.map(c => distancia(c[a], c[b])), 0.9)
  const px = seg('tobillo', 'rodilla') + seg('rodilla', 'cadera') + seg('cadera', 'hombro')
  if (!Number.isFinite(px) || px <= 0) return null
  return px / (PROPORCION_PIERNA_TRONCO * estaturaM)
}

export function pxPorMetroPorReferencia(a: Punto, b: Punto, metros = DIAMETRO_DISCO_M): number | null {
  const px = distancia(a, b)
  return px > 5 && metros > 0 ? px / metros : null
}
