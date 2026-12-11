import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analizar, cuadroFantasma } from './analisis.ts'
import { pxPorMetroPorEstatura, PROPORCION_PIERNA_TRONCO } from './calibracion.ts'
import { armarGuardado, guardadoSchema, serieDesdeTelemetria } from './guardado.ts'
import { pasabajos, derivar } from './suavizado.ts'
import { angulo } from './geometria.ts'
import type { Cuadro, Serie } from './tipos.ts'

// Una persona de perfil mirando a la derecha, armada con segmentos de largo fijo.
const PPM = 500, ANCHO = 1000, ALTO = 1400
const PIERNA = 0.44, MUSLO = 0.44, TRONCO = 0.52
const rad = (g: number) => g * Math.PI / 180

function cuerpo(flexion: number, subida = 0): Cuadro {
  const p = (x: number, y: number) => ({ x: 400 + x * PPM, y: ALTO - 100 - y * PPM })
  const tob = { x: 0, y: 0.08 + subida }
  const rod = { x: tob.x + PIERNA * Math.sin(rad(35 * flexion)), y: tob.y + PIERNA * Math.cos(rad(35 * flexion)) }
  const cad = { x: rod.x - MUSLO * Math.sin(rad(80 * flexion)), y: rod.y + MUSLO * Math.cos(rad(80 * flexion)) }
  const hom = { x: cad.x + TRONCO * Math.sin(rad(40 * flexion)), y: cad.y + TRONCO * Math.cos(rad(40 * flexion)) }
  return {
    tobillo: p(tob.x, tob.y), talon: p(tob.x - 0.05, tob.y - 0.06), pie: p(tob.x + 0.15, tob.y - 0.07),
    rodilla: p(rod.x, rod.y), cadera: p(cad.x, cad.y), hombro: p(hom.x, hom.y),
    codo: p(hom.x - 0.12, hom.y - 0.15), muneca: p(hom.x - 0.02, hom.y - 0.02), oreja: p(hom.x + 0.04, hom.y + 0.22),
  }
}

function serieDe(flexiones: number[], fps: number, subidas?: number[]): Serie {
  return { fps, ancho: ANCHO, alto: ALTO, lado: 'der', cuadros: flexiones.map((f, i) => cuerpo(f, subidas?.[i] ?? 0)) }
}

/** Reposo, repeticiones (bajada + subida, cada una con su duración) y reposo. */
function sentadillas(duraciones: number[], fps = 30): number[] {
  const v: number[] = Array(Math.round(fps * 0.6)).fill(0)
  for (const d of duraciones) {
    const n = Math.round(d * fps)
    for (let i = 0; i < n; i++) v.push(0.5 - 0.5 * Math.cos(2 * Math.PI * i / n))
    v.push(...Array(Math.round(fps * 0.4)).fill(0))
  }
  return v
}

test('el pasabajos conserva una señal lenta y la derivada da la pendiente', () => {
  const fps = 30
  const recta = Array.from({ length: 60 }, (_, i) => i / fps * 0.5)
  const suave = pasabajos(recta, fps)
  assert.ok(Math.abs(suave[30] - recta[30]) < 0.005)
  assert.ok(Math.abs(derivar(recta, fps)[30] - 0.5) < 1e-9)
})

test('ángulo de una articulación extendida y en ángulo recto', () => {
  assert.equal(Math.round(angulo({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 })), 180)
  assert.equal(Math.round(angulo({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })), 90)
})

test('calibración por estatura recupera los píxeles por metro', () => {
  const estatura = (PIERNA + MUSLO + TRONCO) / PROPORCION_PIERNA_TRONCO
  const ppm = pxPorMetroPorEstatura(serieDe(sentadillas([2]), 30), estatura)
  assert.ok(ppm && Math.abs(ppm - PPM) / PPM < 0.02, `ppm ${ppm}`)
})

test('sentadilla: cuenta las repeticiones y mide la pérdida de velocidad', () => {
  const a = analizar(serieDe(sentadillas([2, 2.5, 3.2]), 30), 'sentadilla', PPM)
  assert.equal(a.reps.length, 3)
  // El hombro (barra) recorre ~0,56 m en ~1 s de subida en la primera.
  assert.ok(a.reps[0].velMedia > 0.35 && a.reps[0].velMedia < 0.9, `vmc ${a.reps[0].velMedia}`)
  assert.ok(a.reps[2].perdidaPct > 20, `pérdida ${a.reps[2].perdidaPct}`)
  assert.equal(a.reps[0].perdidaPct, 0)
  assert.ok(a.reps[0].checks.length >= 6)
  assert.ok(a.resumen.puntaje !== null && a.resumen.puntaje > 0 && a.resumen.puntaje <= 100)
  // La cadera queda unos 8 cm sobre paralelo: la profundidad no puede dar ok.
  const prof = a.reps[0].checks.find(c => c.id === 'profundidad')!
  assert.notEqual(prof.estado, 'ok')
  // Fantasma: en la tercera repetición apunta a un cuadro de la primera.
  const f = cuadroFantasma(a, a.reps[2].extremo)!
  assert.ok(Math.abs(f - a.reps[0].extremo) <= 1)
})

test('sin movimiento no inventa repeticiones', () => {
  const a = analizar(serieDe(Array(90).fill(0), 30), 'sentadilla', PPM)
  assert.equal(a.reps.length, 0)
  assert.equal(a.resumen.puntaje, null)
})

test('CMJ: la altura sale del tiempo de vuelo', () => {
  const fps = 60, g = 9.81, vuelo = 0.5
  const flex: number[] = [], sube: number[] = []
  const quieto = (s: number) => { for (let i = 0; i < s * fps; i++) { flex.push(0); sube.push(0) } }
  quieto(0.5)
  for (let i = 0; i < 0.5 * fps; i++) { flex.push(0.45 * (0.5 - 0.5 * Math.cos(Math.PI * i / (0.5 * fps)))); sube.push(0) }
  for (let i = 0; i < 0.25 * fps; i++) { flex.push(0.45 * (0.5 + 0.5 * Math.cos(Math.PI * i / (0.25 * fps)))); sube.push(0) }
  const v0 = g * vuelo / 2
  for (let i = 1; i < vuelo * fps; i++) { const t = i / fps; flex.push(0); sube.push(v0 * t - g * t * t / 2) }
  for (let i = 0; i < 0.3 * fps; i++) { flex.push(0.3 * Math.sin(Math.PI * i / (0.3 * fps))); sube.push(0) }
  quieto(0.6)
  const a = analizar(serieDe(flex, fps, sube), 'cmj', PPM)
  assert.equal(a.reps.length, 1)
  const altura = a.reps[0].salto!.altura
  assert.ok(Math.abs(altura - g * vuelo * vuelo / 8) < 0.06, `altura ${altura}`)
})

test('lo guardado pasa la validación y reconstruye el mismo análisis', () => {
  const a = analizar(serieDe(sentadillas([2, 2.4]), 30), 'sentadilla', PPM)
  const g = armarGuardado(a, { duracionMs: 6000, calibracion: 'estatura', estaturaCm: 180, cargaKg: 60 })
  const ok = guardadoSchema.parse(JSON.parse(JSON.stringify(g)))
  const b = analizar(serieDesdeTelemetria(ok.telemetria), 'sentadilla', g.px_por_metro)
  assert.equal(b.reps.length, a.reps.length)
  assert.ok(Math.abs(b.reps[0].velMedia - a.reps[0].velMedia) < 0.02)
  assert.ok(JSON.stringify(g.telemetria).length < 80_000)
})
