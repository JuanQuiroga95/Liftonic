import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PROGRAMAS_BASE, planDesdeBase, programaSchema, expandirFases, curvaPeriodizacion, factorSemana, semanasTotales } from './programas.ts'

const aPrograma = (b: (typeof PROGRAMAS_BASE)[number]) => ({ nombre: b.nombre, objetivo: b.objetivo, tipo: b.tipo,
  fases: b.fases.map(f => ({ ...f, dias: f.dias.map(d => ({ dia: d.dia, plan: planDesdeBase(d.sesion, () => 1) })) })) })

test('los programas listos validan con el esquema real de sesiones', () => {
  for (const b of PROGRAMAS_BASE) assert.doesNotThrow(() => programaSchema.parse(aPrograma(b)), b.nombre)
})

test('expandir: fechas por semana y día, progresión y descarga', () => {
  const p = programaSchema.parse(aPrograma(PROGRAMAS_BASE.find(b => b.clave === 'principiante-3')!))
  p.fases[0].dias[0].plan.bloques[0].ejercicios[0].series = p.fases[0].dias[0].plan.bloques[0].ejercicios[0].series.map(s => ({ ...s, kg_obj: 40 }))
  const s = expandirFases(p.fases, '2026-10-05')
  assert.equal(s.length, semanasTotales(p.fases) * 3)
  assert.deepEqual(s.slice(0, 3).map(x => x.fecha), ['2026-10-05', '2026-10-07', '2026-10-09'])
  assert.equal(s[3].fecha, '2026-10-12')
  // Semana 2 de la fase 1: +2,5 % sobre 40 kg = 41 kg; la fase 2 arranca en la semana 5.
  assert.equal(s[3].plan.bloques[0].ejercicios[0].series[0].kg_obj, 41)
  assert.equal(s[12].fecha, '2026-11-02')
  assert.match(s[3].plan.titulo, /Adaptación S2/)
  // Última semana de la fase 2 con descarga: una serie menos.
  const ultima = s.at(-1)!
  assert.match(ultima.plan.titulo, /descarga/)
  assert.equal(ultima.plan.bloques[0].ejercicios[0].series.length, 2)
  assert.ok(factorSemana({ progresion_pct: 2.5, descarga: true, semanas: 4 }, 3).factor < 1)
  // Una sola fase (readaptación): arranca en la fecha pedida.
  const r = programaSchema.parse(aPrograma(PROGRAMAS_BASE.find(b => b.tipo === 'readaptacion')!))
  const f2 = expandirFases(r.fases, '2026-10-19', 1, 1)
  assert.ok(f2.every(x => x.fase === 1))
  assert.equal(f2[0].fecha, '2026-10-19')
})

test('curva de periodización: una fila por semana, la descarga baja', () => {
  const p = programaSchema.parse(aPrograma(PROGRAMAS_BASE.find(b => b.clave === 'gluteos-4')!))
  const c = curvaPeriodizacion(p.fases)
  assert.equal(c.length, 8)
  assert.deepEqual(c.map(x => x.semana), [1, 2, 3, 4, 5, 6, 7, 8])
  assert.ok(c[7].descarga && c[7].intensidad < c[6].intensidad && c[7].volumen < c[6].volumen)
})
