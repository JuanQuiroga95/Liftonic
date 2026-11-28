import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evaluacionSchema, comparar } from './evaluaciones.ts'

test('una evaluación rechaza valores imposibles y fotos que no son imagen', () => {
  assert.equal(evaluacionSchema.safeParse({ fecha: '2026-09-30', peso_kg: 72.5 }).success, true)
  assert.equal(evaluacionSchema.safeParse({ fecha: '2026-09-30', grasa_pct: 90 }).success, false)
  assert.equal(evaluacionSchema.safeParse({ fecha: '2026-09-30', perimetros: { cintura: 5 } }).success, false)
  assert.equal(evaluacionSchema.safeParse({ fecha: '2026-09-30', fotos: ['data:text/html;base64,PGgxPg=='] }).success, false)
  assert.equal(evaluacionSchema.safeParse({ fecha: '2026-02-30' }).success, false)
})

test('la comparativa entre dos fechas muestra solo lo medido y la diferencia', () => {
  const a = evaluacionSchema.parse({ fecha: '2026-08-01', peso_kg: 80, grasa_pct: 22.4, perimetros: { cintura: 90 }, tests: [{ nombre: 'Sentadilla 1RM', valor: 100, unidad: 'kg' }] })
  const b = evaluacionSchema.parse({ fecha: '2026-09-30', peso_kg: 78.6, grasa_pct: 19.9, masa_magra_kg: 60, perimetros: { cintura: 86 }, tests: [{ nombre: 'sentadilla 1rm', valor: 112.5, unidad: 'kg' }] })
  const d = Object.fromEntries(comparar(a, b).map(x => [x.clave, x]))
  assert.equal(d.peso_kg.diff, -1.4); assert.equal(d.grasa_pct.diff, -2.5); assert.equal(d.grasa_pct.sentido, -1)
  assert.equal(d.perimetro_cintura.diff, -4)
  assert.equal(d.masa_magra_kg.antes, null); assert.equal(d.masa_magra_kg.diff, null)
  assert.equal(d['test_sentadilla 1rm'].diff, 12.5); assert.equal(d['test_sentadilla 1rm'].unidad, 'kg')
  assert.equal(d.perimetro_brazo, undefined)
})
