import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parEvaluaciones, evolucionRm, lineaSvg, informeEvolucionHtml, resumenWhatsapp, type DatosInforme } from './informe.ts'

const ev = (fecha: string, peso_kg: number, grasa_pct: number | null = null, fotos: string[] = []) =>
  ({ fecha, peso_kg, grasa_pct, masa_magra_kg: null, perimetros: {}, tests: [], fotos, notas: '' }) as any

test('parEvaluaciones: la primera del período contra la última; si no hay, la previa', () => {
  const l = [ev('2026-01-10', 80), ev('2026-03-01', 78), ev('2026-04-01', 76)]
  const p = parEvaluaciones(l, '2026-02-01', '2026-04-30')
  assert.deepEqual([p.antes?.fecha, p.despues?.fecha], ['2026-03-01', '2026-04-01'])
  // Una sola en el período: se compara con la última de antes.
  assert.equal(parEvaluaciones(l, '2026-03-15', '2026-04-30').antes?.fecha, '2026-03-01')
  assert.equal(parEvaluaciones([ev('2026-04-01', 76)], '2026-01-01', '2026-04-30').antes, null)
})

test('evolucionRm: referencia previa al período y mejor marca dentro', () => {
  const r = evolucionRm([
    { ejercicio: 'Sentadilla', rm_estimado: 100, realizado_el: '2026-01-05' },
    { ejercicio: 'Sentadilla', rm_estimado: 110, realizado_el: '2026-03-05' },
    { ejercicio: 'Sentadilla', rm_estimado: 115, realizado_el: '2026-04-05' },
    { ejercicio: 'Press banca', rm_estimado: 60, realizado_el: '2026-01-05' },
    { ejercicio: 'Remo', rm_estimado: null, realizado_el: null },
  ], '2026-02-01', '2026-04-30')
  assert.deepEqual(r, [{ ejercicio: 'Sentadilla', inicio: 100, mejor: 115, pct: 15 }])
})

test('lineaSvg: hace falta más de un punto; rotula los extremos', () => {
  assert.equal(lineaSvg([{ fecha: '2026-01-01', v: 1 }]), '')
  const s = lineaSvg([{ fecha: '2026-01-01', v: 80 }, { fecha: '2026-02-01', v: 77.5 }], { unidad: ' kg' })
  assert.match(s, /^<svg/)
  assert.match(s, /80 kg/)
  assert.match(s, /77,5 kg/)
})

test('informe: escapa el texto, muestra el cambio y arma el resumen de WhatsApp', () => {
  const d: DatosInforme = {
    cliente: { nombre: 'Ana <b>López</b>', objetivo: 'Bajar grasa' }, desde: '2026-02-01', hasta: '2026-04-30',
    evaluaciones: [ev('2026-02-02', 70, 30), ev('2026-04-20', 67, 26.5)],
    tests: [], progreso: { adherencia: 88, diasTotal: 40, records: [] }, checkins: [{ fecha: '2026-04-01', puntaje: 80 }], dolores: [],
  }
  const h = informeEvolucionHtml(d)
  assert.ok(!h.includes('<b>López</b>'))
  assert.match(h, /Ana &lt;b&gt;López/)
  assert.match(h, /class="bien">▼ -3,5 %/)
  const w = resumenWhatsapp(d)
  assert.match(w, /^¡Hola Ana/)
  assert.match(w, /Adherencia: 88%/)
})
