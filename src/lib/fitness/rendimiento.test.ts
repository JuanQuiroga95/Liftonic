import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rendimiento, type SerieRendimiento } from './rendimiento.ts'

const HOY = '2026-10-02'
let sid = 0
// Una sesión con una serie por ejercicio: [ejercicio_id, kg, reps, rir?, kg_obj?]
const sesion = (fecha: string, ...ejs: [number, number, number, (number | null)?, (number | null)?][]): SerieRendimiento[] => {
  sid++
  return ejs.map(([id, kg, reps, rir = 2, kg_obj = null]) => ({ sesion_id: sid, fecha, ejercicio_id: id, ejercicio: `Ej ${id}`, kg, reps, rir, tipo: 'efectiva', kg_obj }))
}
// 4 sesiones de base y 2 recientes de los ejercicios 1 y 2, con los kg que se pidan para las recientes.
const historial = (kgRecientes: [number, number], fechas = ['2026-09-10', '2026-09-14', '2026-09-17', '2026-09-21', '2026-09-28', '2026-10-01']) => [
  ...fechas.slice(0, 4).flatMap(f => sesion(f, [1, 100, 5], [2, 60, 8])),
  ...fechas.slice(4).flatMap(f => sesion(f, [1, kgRecientes[0], 5], [2, kgRecientes[1], 8])),
]

test('caída real: dos ejercicios bajan más del 10% en las dos últimas sesiones', () => {
  const r = rendimiento(historial([85, 50]), HOY)
  assert.equal(r.estado, 'caida')
  assert.equal(r.caidas.length, 2)
  assert.equal(r.ejercicios[0].sesiones_base, 4)
  assert.equal(r.ejercicios[0].sesiones_recientes, 2)
  assert.ok(r.caidas.every(e => e.cambio_pct <= -10))
  assert.match(r.motivo!, /2 de 2 ejercicios/)
})

test('una baja del 5% o un solo ejercicio en baja no alcanzan', () => {
  assert.equal(rendimiento(historial([95, 57]), HOY).estado, 'estable')
  assert.equal(rendimiento(historial([85, 60]), HOY).estado, 'estable')
})

test('un solo mal día no alcanza: la otra sesión reciente está bien', () => {
  const series = [
    ...['2026-09-10', '2026-09-14', '2026-09-17', '2026-09-21'].flatMap(f => sesion(f, [1, 100, 5], [2, 60, 8])),
    ...sesion('2026-09-28', [1, 80, 5], [2, 45, 8]),
    ...sesion('2026-10-01', [1, 100, 5], [2, 60, 8]),
  ]
  assert.equal(rendimiento(series, HOY).estado, 'estable')
})

test('sin registros suficientes es sin_datos, no cero ni caída', () => {
  assert.equal(rendimiento([], HOY).estado, 'sin_datos')
  const pocas = [...sesion('2026-09-28', [1, 100, 5]), ...sesion('2026-10-01', [1, 70, 5])]
  const r = rendimiento(pocas, HOY)
  assert.equal(r.estado, 'sin_datos'); assert.equal(r.comparables, 0); assert.equal(r.motivo, null)
})

test('volver de una pausa larga no es caída', () => {
  const r = rendimiento(historial([80, 45], ['2026-08-01', '2026-08-04', '2026-08-07', '2026-08-10', '2026-09-28', '2026-10-01']), HOY)
  assert.equal(r.estado, 'sin_datos')
})

test('si no entrenó en las últimas dos semanas lo cubre la inactividad, no el rendimiento', () => {
  const r = rendimiento(historial([80, 45], ['2026-08-20', '2026-08-23', '2026-08-26', '2026-08-29', '2026-09-03', '2026-09-06']), HOY)
  assert.equal(r.estado, 'sin_datos')
})

test('una descarga que bajó el profe no cuenta como caída', () => {
  const series = [
    ...['2026-09-10', '2026-09-14', '2026-09-17', '2026-09-21'].flatMap(f => sesion(f, [1, 100, 5, 2, 100], [2, 60, 8, 2, 60])),
    ...['2026-09-28', '2026-10-01'].flatMap(f => sesion(f, [1, 80, 5, 2, 80], [2, 48, 8, 2, 48])),
  ]
  assert.equal(rendimiento(series, HOY).estado, 'sin_datos')
})

test('cambiar de rutina no genera alerta: los ejercicios nuevos no tienen base', () => {
  const series = [
    ...['2026-09-10', '2026-09-14', '2026-09-17', '2026-09-21'].flatMap(f => sesion(f, [1, 100, 5], [2, 60, 8])),
    ...['2026-09-28', '2026-10-01'].flatMap(f => sesion(f, [3, 40, 10], [4, 20, 12])),
  ]
  const r = rendimiento(series, HOY)
  assert.notEqual(r.estado, 'caida')
  assert.deepEqual(r.ejercicios.map(e => e.ejercicio_id).sort(), [1, 2])
})

test('las series livianas a propósito (RIR 5+) y las de aproximación no entran', () => {
  const series = [
    ...['2026-09-10', '2026-09-14', '2026-09-17', '2026-09-21'].flatMap(f => sesion(f, [1, 100, 5], [2, 60, 8])),
    ...['2026-09-28', '2026-10-01'].flatMap(f => sesion(f, [1, 60, 5, 6], [2, 30, 8, 6])),
  ]
  const r = rendimiento(series, HOY)
  assert.notEqual(r.estado, 'caida')
  assert.ok(r.ejercicios.every(e => e.hasta <= '2026-09-21'))
  const aprox = historial([85, 50]).map(s => s.fecha >= '2026-09-28' ? { ...s, tipo: 'aproximacion' } : s)
  assert.notEqual(rendimiento(aprox, HOY).estado, 'caida')
})

test('las sesiones futuras no se usan', () => {
  const r = rendimiento([...historial([100, 60]), ...sesion('2026-10-05', [1, 50, 5], [2, 30, 8])], HOY)
  assert.equal(r.estado, 'estable')
})
