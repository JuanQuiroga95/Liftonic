import { test } from 'node:test'
import assert from 'node:assert/strict'
import { zonaIntensidad, kgDesdePct, pctDesdeKg, alertaDescarga, type SerieIntensidad } from './intensidad.ts'

test('zonas: 50 verde, 60 amarillo, 70 naranja, 80 o más rojo; sin dato no hay zona', () => {
  assert.equal(zonaIntensidad(50)!.zona, 'liviana')
  assert.equal(zonaIntensidad(60)!.zona, 'moderada')
  assert.equal(zonaIntensidad(79)!.zona, 'pesada')
  assert.equal(zonaIntensidad(80)!.zona, 'maxima')
  assert.equal(zonaIntensidad(null), null); assert.equal(zonaIntensidad(0), null)
})

test('conversiones con el RM: kg redondeados a 0,5 y % entero', () => {
  assert.equal(kgDesdePct(100, 80), 80)
  assert.equal(kgDesdePct(87, 75), 65.5)
  assert.equal(pctDesdeKg(100, 62.5), 63)
})

const HOY = '2026-10-02' // viernes; semana del lunes 28/9
let sid = 0
const s = (fecha: string, kg: number, ej = 1, rir: number | null = 2): SerieIntensidad => ({ sesion_id: ++sid, fecha, ejercicio_id: ej, ejercicio: ej === 1 ? 'Press banca' : 'Sentadilla', kg, reps: 3, rir, tipo: 'efectiva' })
const test100 = [{ ejercicio_id: 1, realizado_el: '2026-09-01', rm_estimado: 100 }]

test('descarga: tres semanas seguidas al 80% o más del RM del test', () => {
  const r = alertaDescarga([s('2026-09-15', 82), s('2026-09-22', 85), s('2026-09-29', 84)], test100, HOY)
  assert.equal(r.estado, 'descarga')
  assert.equal(r.ejercicios[0].racha, 3)
  assert.deepEqual(r.ejercicios[0].semanas.map(w => w.pct), [82, 85, 84])
  assert.equal(r.ejercicios[0].semanas[0].ref, 'test')
  assert.match(r.motivo!, /Press banca: 3 semanas/)
})

test('dos semanas no alcanzan, y una semana más liviana corta la racha', () => {
  assert.equal(alertaDescarga([s('2026-09-22', 85), s('2026-09-29', 84)], test100, HOY).estado, 'ok')
  assert.equal(alertaDescarga([s('2026-09-15', 82), s('2026-09-22', 65), s('2026-09-29', 84)], test100, HOY).ejercicios[0].racha, 1)
})

test('una semana sin el ejercicio corta la racha', () => {
  const r = alertaDescarga([s('2026-09-08', 82), s('2026-09-15', 85), s('2026-09-29', 84)], test100, HOY)
  assert.equal(r.ejercicios[0].racha, 1); assert.equal(r.estado, 'ok')
})

test('una racha vieja (sin el ejercicio hace dos semanas) no alerta', () => {
  const r = alertaDescarga([s('2026-08-31', 82), s('2026-09-07', 85), s('2026-09-14', 84)], test100, HOY)
  assert.equal(r.estado, 'ok')
})

test('sin test usa el mejor 1RM estimado de sus series; las livianas a propósito no cuentan', () => {
  // 3 reps @RIR2 ≈ 5RM: trabajar así ya es estar cerca del 87% del 1RM estimado.
  const r = alertaDescarga([s('2026-09-15', 100), s('2026-09-22', 100), s('2026-09-29', 100)], [], HOY)
  assert.equal(r.ejercicios[0].semanas[0].ref, 'estimado')
  assert.equal(r.estado, 'descarga')
  const livianas = alertaDescarga([s('2026-09-15', 100, 1, 6), s('2026-09-22', 100, 1, 6)], [], HOY)
  assert.equal(livianas.estado, 'sin_datos')
})

test('sin test y sin RIR no se estima nada: 6 reps "al fallo" daban siempre 86 %', () => {
  const sinRir = (fecha: string) => ({ ...s(fecha, 20, 1, null), reps: 6 })
  const r = alertaDescarga([sinRir('2026-09-15'), sinRir('2026-09-22'), sinRir('2026-09-29')], [], HOY)
  assert.equal(r.estado, 'sin_datos')
  // Con test sí se mide, aunque no tenga RIR.
  assert.equal(alertaDescarga([sinRir('2026-09-15')], [{ ejercicio_id: 1, realizado_el: '2026-09-01', rm_estimado: 100 }], HOY).ejercicios[0].semanas[0].pct, 20)
})

test('saltos y lanzamientos no entran en la alerta', () => {
  const salto = (fecha: string) => ({ ...s(fecha, 100), ejercicio: 'Saltos con carga' })
  assert.equal(alertaDescarga([salto('2026-09-15'), salto('2026-09-22'), salto('2026-09-29')], [], HOY).estado, 'sin_datos')
})
