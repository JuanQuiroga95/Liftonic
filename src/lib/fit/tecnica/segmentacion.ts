// ─── Detección de repeticiones ──────────────────────────────────────────────
// Se trabaja sobre la "excursión": cuánto se aleja el punto guía (cadera,
// muñeca) de su posición de reposo. En sentadilla y banca el reposo es arriba
// y la excursión va hacia abajo; en peso muerto el reposo es el piso y va
// hacia arriba. Una repetición es salir del reposo, llegar al extremo y volver.
//
// Para no contar temblores como repeticiones hay histéresis: se entra a una
// repetición al pasar el 55 % del rango del clip y se sale al volver por
// debajo del 25 %, y el rango tiene que superar un mínimo en metros.

import { argMax, argMin, percentil } from './geometria.ts'
import type { Repeticion } from './tipos.ts'

const ENTRADA = 0.55
const SALIDA = 0.25
const REPOSO = 0.03

interface Ventana { extremo: number; inicio: number; fin: number }

/** Repeticiones sobre la excursión `e` (metros, crece al alejarse del reposo). */
export function ventanasDeExcursion(e: number[], fps: number, minAmplitud: number): Ventana[] {
  const n = e.length
  if (n < Math.max(5, fps * 0.4)) return []
  const base = percentil(e, 0.05), tope = percentil(e, 0.95)
  const rango = tope - base
  if (!(rango >= minAmplitud)) return []
  const alto = base + ENTRADA * rango, bajo = base + SALIDA * rango
  const crudas: [number, number][] = []
  let dentro = false, entrada = 0
  for (let i = 0; i < n; i++) {
    if (!dentro && e[i] > alto) { dentro = true; entrada = i }
    else if (dentro && e[i] < bajo) { crudas.push([entrada, i]); dentro = false }
  }
  // Una repetición que no volvió antes de que termine el video no se cuenta.
  const ventanas: Ventana[] = []
  crudas.forEach(([a, b], k) => {
    const limiteAtras = k ? crudas[k - 1][1] : 0
    const limiteAdelante = k < crudas.length - 1 ? crudas[k + 1][0] : n - 1
    const extremo = argMax(e, a, b)
    // Inicio: el último cuadro "en reposo" antes de salir; fin: el primero al volver.
    const pisoAtras = e[argMin(e, limiteAtras, a)]
    let inicio = a
    while (inicio > limiteAtras && e[inicio - 1] < e[inicio] && e[inicio] > pisoAtras + REPOSO * rango) inicio--
    const pisoAdelante = e[argMin(e, b, limiteAdelante)]
    let fin = b
    while (fin < limiteAdelante && e[fin + 1] < e[fin] && e[fin] > pisoAdelante + REPOSO * rango) fin++
    if (fin - inicio >= fps * 0.3) ventanas.push({ extremo, inicio, fin })
  })
  return ventanas
}

export function segmentarRepeticiones(e: number[], fps: number, minAmplitud: number, concentricaPrimero: boolean): Repeticion[] {
  return ventanasDeExcursion(e, fps, minAmplitud).map((v, i) => ({
    n: i + 1, inicio: v.inicio, extremo: v.extremo, fin: v.fin,
    concentrica: concentricaPrimero ? [v.inicio, v.extremo] : [v.extremo, v.fin],
    excentrica: concentricaPrimero ? [v.extremo, v.fin] : [v.inicio, v.extremo],
  }))
}

/**
 * Saltos: el despegue y el aterrizaje salen de los pies (talón y punta) que se
 * despegan del piso más de 4 cm. El contramovimiento es el punto más bajo de la
 * cadera antes de despegar.
 */
export function segmentarSaltos(alturaPies: number[], alturaCadera: number[], fps: number): Repeticion[] {
  const n = alturaPies.length
  if (n < fps * 0.5) return []
  const piso = percentil(alturaPies, 0.2)
  const umbral = piso + 0.04
  const vuelos: [number, number][] = []
  let enAire = false, despegue = 0
  for (let i = 0; i < n; i++) {
    if (!enAire && alturaPies[i] > umbral) { enAire = true; despegue = i }
    else if (enAire && alturaPies[i] <= umbral) {
      enAire = false
      // El umbral de 4 cm evita falsos despegues, pero se come el principio y
      // el final del vuelo: se extiende hasta donde el pie estaba a 1 cm del piso.
      let d = despegue, a = i
      while (d > 0 && alturaPies[d - 1] > piso + 0.01) d--
      while (a < n - 1 && alturaPies[a] > piso + 0.01) a++
      if ((a - d) / fps >= 0.1) vuelos.push([d, a])
    }
  }
  const reps: Repeticion[] = []
  vuelos.forEach(([d, a], k) => {
    const limiteAtras = k ? vuelos[k - 1][1] : 0
    const limiteAdelante = k < vuelos.length - 1 ? vuelos[k + 1][0] : n - 1
    const fondo = argMin(alturaCadera, limiteAtras, d)
    const parado = percentil(alturaCadera.slice(limiteAtras, d + 1), 0.8)
    let inicio = fondo
    while (inicio > limiteAtras && alturaCadera[inicio - 1] > alturaCadera[inicio] && alturaCadera[inicio] < parado - 0.02) inicio--
    // Fin: cuando la cadera vuelve a la altura de parado tras amortiguar, o 1 s después de aterrizar.
    const tope = Math.min(limiteAdelante, a + Math.round(fps))
    const amortiguacion = argMin(alturaCadera, a, tope)
    let fin = amortiguacion
    while (fin < tope && alturaCadera[fin] < parado - 0.02) fin++
    reps.push({ n: k + 1, inicio, extremo: fondo, fin, concentrica: [fondo, d], excentrica: [inicio, fondo], vuelo: [d, a] })
  })
  return reps
}
