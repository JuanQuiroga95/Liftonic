import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rangoDe, xpParaNivel, xpSesion, xpTotal, RANGOS } from './rangos.ts'

test('arranca en Bronce IV y el primer entreno ya sube', () => {
  assert.equal(rangoDe(0).titulo, 'Bronce IV')
  assert.equal(rangoDe(xpSesion(18, 0)).titulo, 'Bronce III')
})

test('cuatro niveles por rango, de Bronce a Gran Maestro', () => {
  assert.equal(rangoDe(xpParaNivel(5)).titulo, 'Plata IV')
  assert.equal(rangoDe(xpParaNivel(12)).titulo, 'Oro I')
  assert.equal(rangoDe(xpParaNivel(29)).titulo, 'Gran Maestro')
  assert.equal(rangoDe(xpParaNivel(40)).titulo, 'Gran Maestro')
  assert.deepEqual(RANGOS.map(r => r.nombre), ['Bronce', 'Plata', 'Oro', 'Platino', 'Esmeralda', 'Diamante', 'Maestro', 'Gran Maestro'])
})

test('el progreso del nivel y lo que falta para el rango siguiente', () => {
  const r = rangoDe(xpParaNivel(6) + 100)
  assert.equal(r.titulo, 'Plata III')
  assert.equal(r.xpNivel, 100)
  assert.equal(r.pct, Math.round(100 / r.costo * 100))
  assert.equal(r.siguiente?.nombre, 'Oro')
  assert.equal(r.nivelesAlSiguiente, 3)
  assert.equal(rangoDe(xpParaNivel(30)).siguiente, null)
})

test('con tres sesiones por semana Gran Maestro llega en menos de un año', () => {
  const semanas = 48
  const xp = xpTotal({ sesionesHechas: semanas * 3, series: semanas * 3 * 18, records: 40, semanasCumplidas: semanas })
  assert.equal(rangoDe(xp).rango.nombre, 'Gran Maestro')
  const dosMeses = xpTotal({ sesionesHechas: 24, series: 24 * 18, records: 8, semanasCumplidas: 8 })
  assert.equal(rangoDe(dosMeses).rango.nombre, 'Oro')
})
