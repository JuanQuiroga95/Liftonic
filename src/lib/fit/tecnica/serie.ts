// ─── De las poses crudas a una serie analizable ─────────────────────────────
// Se elige el lado del cuerpo que mira a la cámara (el que MediaPipe ve mejor),
// se pasa a píxeles, se rellenan los cuadros perdidos y se suaviza.

import { ARTICULACIONES, INDICES_MEDIAPIPE, type Cuadro, type Lado, type PosesCrudas, type Serie } from './tipos.ts'
import { pasabajos, rellenarHuecos } from './suavizado.ts'

/** Debajo de esta visibilidad el punto se descarta y se interpola. */
const VISIBILIDAD_MIN = 0.3

export function elegirLado(poses: PosesCrudas): Lado {
  let izq = 0, der = 0
  for (const c of poses.cuadros) {
    if (!c) continue
    for (const a of ARTICULACIONES) {
      const [i, d] = INDICES_MEDIAPIPE[a]
      izq += c[i]?.visibility ?? 0
      der += c[d]?.visibility ?? 0
    }
  }
  return izq >= der ? 'izq' : 'der'
}

/** Qué parte del clip tiene a la persona bien vista (0–1). */
export function coberturaDeteccion(poses: PosesCrudas): number {
  if (!poses.cuadros.length) return 0
  return poses.cuadros.filter(Boolean).length / poses.cuadros.length
}

export function construirSerie(poses: PosesCrudas, corteHz = 6): Serie {
  const lado = elegirLado(poses)
  const k = lado === 'izq' ? 0 : 1
  const n = poses.cuadros.length
  const columnas = {} as Record<string, number[]>
  for (const a of ARTICULACIONES) {
    const idx = INDICES_MEDIAPIPE[a][k]
    const xs: number[] = [], ys: number[] = []
    for (const c of poses.cuadros) {
      const p = c?.[idx]
      const ok = p && (p.visibility ?? 1) >= VISIBILIDAD_MIN
      xs.push(ok ? p.x * poses.ancho : NaN)
      ys.push(ok ? p.y * poses.alto : NaN)
    }
    columnas[a + 'x'] = pasabajos(rellenarHuecos(xs), poses.fps, corteHz)
    columnas[a + 'y'] = pasabajos(rellenarHuecos(ys), poses.fps, corteHz)
  }
  const cuadros: Cuadro[] = Array.from({ length: n }, (_, i) => {
    const c = {} as Cuadro
    for (const a of ARTICULACIONES) c[a] = { x: columnas[a + 'x'][i], y: columnas[a + 'y'][i] }
    return c
  })
  return { fps: poses.fps, ancho: poses.ancho, alto: poses.alto, lado, cuadros }
}
