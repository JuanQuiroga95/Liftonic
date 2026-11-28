import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calcularMeta, momentosDelDia, repartoComidas, conRegistrados, testNutriSchema } from './metaNutri.ts'

const base = testNutriSchema.parse({ objetivo: 'perder', sexo: 'masculino', edad: 30, altura: 180, peso: 80, peso_objetivo: 70, trabajo: 'sentado', entrenos_semana: 4 })

test('meta: déficit moderado con Mifflin, franja ±5 % y fecha estimada al peso objetivo', () => {
  const m = calcularMeta(base, '2026-10-07')
  assert.equal(m.formula, 'mifflin')
  assert.equal(m.reposo, 1780)
  assert.equal(m.mantenimiento, 2340)
  assert.equal(m.kcal, 1790)
  assert.deepEqual([m.kcal_min, m.kcal_max], [1700, 1880])
  assert.deepEqual([m.prot_g, m.grasa_g, m.carb_g], [160, 54, 167])
  assert.equal(m.fecha_meta, '2027-02-24')
  assert.equal(m.avisos.length, 0)
})

test('meta: los macros cierran con las kcal del objetivo', () => {
  for (const objetivo of ['perder', 'mantener', 'recomponer', 'ganar'] as const) {
    const m = calcularMeta({ ...base, objetivo }, '2026-10-07')
    assert.ok(Math.abs(m.prot_g * 4 + m.carb_g * 4 + m.grasa_g * 9 - m.kcal) < 20, objetivo)
  }
})

test('meta: el déficit no pasa el 25 % ni baja del reposo, y lo avisa', () => {
  const m = calcularMeta({ ...base, sexo: 'femenino', peso: 52, altura: 158, peso_objetivo: 45, ritmo: 'rapido', entrenos_semana: 0 }, '2026-10-07')
  assert.ok(m.kcal >= 1200)
  assert.ok(m.kcal >= m.reposo - 10)
  assert.ok(m.avisos.length >= 1)
  assert.ok(m.kg_semana < 0.75)
})

test('meta: con % de grasa usa Katch–McArdle; ganar lleva superávit y mantener no tiene fecha', () => {
  const k = calcularMeta({ ...base, grasa_pct: 15, objetivo: 'ganar', peso_objetivo: 85 }, '2026-10-07')
  assert.equal(k.formula, 'katch')
  assert.equal(k.reposo, Math.round(370 + 21.6 * 68))
  assert.ok(k.kcal > k.mantenimiento)
  assert.ok(k.fecha_meta)
  assert.equal(calcularMeta({ ...base, objetivo: 'mantener' }, '2026-10-07').fecha_meta, null)
})

test('meta: con IMC > 30 la proteína va sobre el peso de referencia', () => {
  const m = calcularMeta({ ...base, peso: 130, peso_objetivo: 100 }, '2026-10-07')
  assert.equal(m.prot_g, Math.round(25 * 1.8 ** 2 * 2))
})

test('el test rechaza menores', () => {
  assert.equal(testNutriSchema.safeParse({ ...base, edad: 16 }).success, false)
})

test('comidas del día según cuántas comidas y snacks eligió', () => {
  assert.deepEqual(momentosDelDia(3, 0), ['desayuno', 'almuerzo', 'cena'])
  assert.deepEqual(momentosDelDia(3, 2), ['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena'])
  assert.deepEqual(momentosDelDia(4, 2), ['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena', 'colacion'])
  assert.deepEqual(momentosDelDia(2, 1), ['media_manana', 'almuerzo', 'cena'])
  assert.deepEqual(conRegistrados(momentosDelDia(3, 0), ['pre_entreno']), ['desayuno', 'almuerzo', 'pre_entreno', 'cena'])
  const r = repartoComidas(momentosDelDia(3, 1), 2000)
  assert.ok(r.almuerzo > r.desayuno && r.desayuno > r.media_manana)
  assert.ok(Math.abs(Object.values(r).reduce((s, x) => s + x, 0) - 2000) <= 20)
})

test('sugerencias: lo más registrado por comida, con la última cantidad usada', async () => {
  const { sugerenciasFrecuentes } = await import('./nutricion.ts')
  const it = (nombre: string, gramos: number, alimento_id: number | null = null) => ({ alimento_id, nombre, gramos, kcal: gramos, prot: 0, carb: 0, grasa: 0 })
  const s = sugerenciasFrecuentes([
    { momento: 'almuerzo', items: [it('Milanesa', 240, 5), it('Ensalada', 200)] },
    { momento: 'almuerzo', items: [it('Milanesa', 180, 5)] },
    { momento: 'cena', items: [it('Huevo', 100)] },
  ])
  assert.deepEqual(s.almuerzo.map(x => [x.nombre, x.veces, x.gramos]), [['Milanesa', 2, 240], ['Ensalada', 1, 200]])
  assert.equal(s.cena.length, 1)
})

test('pasos: solo suman los que pasan la base de su actividad, y solo sobre el objetivo del test', async () => {
  const { kcalPorPasos, conPasos } = await import('./metaNutri.ts')
  assert.equal(kcalPorPasos(11000, { peso: 80, trabajo: 'sentado' }), 240)
  assert.equal(kcalPorPasos(4000, { peso: 80, trabajo: 'sentado' }), 0)
  assert.equal(kcalPorPasos(11000, { peso: 80, trabajo: 'caminando' }), 40)
  assert.equal(kcalPorPasos(null, { peso: 80, trabajo: 'sentado' }), 0)
  const o = { kcal_obj: 1790, prot_g: 160, carb_g: 167, grasa_g: 54, kcal_min: 1700, kcal_max: 1880, tipo: 'test' }
  const c = conPasos(o, 11000, { peso: 80, trabajo: 'sentado' })
  assert.deepEqual([c.kcal_obj, c.carb_g, c.kcal_min, c.kcal_max, c.extra_pasos], [2030, 227, 1940, 2120, 240])
  // Sin pasos o con el plan del profe, el objetivo no cambia.
  assert.equal(conPasos(o, undefined, { peso: 80, trabajo: 'sentado' }).kcal_obj, 1790)
  assert.equal(conPasos({ ...o, tipo: 'unico' }, 11000, { peso: 80, trabajo: 'sentado' }).kcal_obj, 1790)
})
