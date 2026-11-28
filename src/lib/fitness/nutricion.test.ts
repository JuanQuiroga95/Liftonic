import { test } from 'node:test'
import assert from 'node:assert/strict'
import { macrosDe, totales, codigoValido, alimentoDesdeOff, esMenor, planVigente, paraCliente, semanaCruzada, planNutriSchema, registroNutriSchema, pctObjetivo } from './nutricion.ts'

test('los macros salen de multiplicar los valores por 100 g', () => {
  assert.deepEqual(macrosDe({ kcal: 130, prot: 2.7, carb: 28, grasa: 0.3 }, 200), { kcal: 260, prot: 5.4, carb: 56, grasa: 0.6 })
  assert.deepEqual(totales([{ kcal: 260, prot: 5.4, carb: 56, grasa: 0.6 }, { kcal: 72, prot: 6.3, carb: 0.4, grasa: 4.8 }]), { kcal: 332, prot: 11.7, carb: 56.4, grasa: 5.4 })
  assert.equal(pctObjetivo(1800, 2000), 90); assert.equal(pctObjetivo(1800, null), null)
})

test('el código de barras se valida con el dígito verificador', () => {
  assert.equal(codigoValido('3017620422003'), true)   // Nutella, EAN-13
  assert.equal(codigoValido('3017620422004'), false)  // un dígito leído mal
  assert.equal(codigoValido('96385074'), true)        // EAN-8
  assert.equal(codigoValido('036000291452'), true)    // UPC-A
  assert.equal(codigoValido('12345'), false); assert.equal(codigoValido('abc'), false)
})

test('Open Food Facts: se toma el producto solo si trae los cuatro macros', () => {
  const off = { status: 1, product: { product_name: 'Yogur natural', brands: 'La Serenísima, Danone', serving_quantity: 190, serving_size: '190 g',
    nutriments: { 'energy-kcal_100g': 81.5, proteins_100g: 3.1, carbohydrates_100g: 11.23, fat_100g: 2.6 } } }
  assert.deepEqual(alimentoDesdeOff('7790742101207', off), { codigo_barras: '7790742101207', nombre: 'Yogur natural', marca: 'La Serenísima', kcal: 82, prot: 3.1, carb: 11.2, grasa: 2.6, porciones: [{ descripcion: '1 porción (190 g)', gramos: 190 }] })
  // Sin kcal pero con kJ se convierte; sin grasas no sirve.
  assert.equal(alimentoDesdeOff('1', { product: { product_name: 'X', nutriments: { 'energy-kj_100g': 418.4, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 } } })?.kcal, 100)
  assert.equal(alimentoDesdeOff('1', { product: { product_name: 'X', nutriments: { 'energy-kcal_100g': 100, proteins_100g: 1, carbohydrates_100g: 1 } } }), null)
  assert.equal(alimentoDesdeOff('1', { status: 0 }), null)
})

test('menores: el cliente no recibe calorías ni macros, pero sí el plan como guía', () => {
  assert.equal(esMenor('2010-10-01', '2026-09-30'), true); assert.equal(esMenor('2008-09-30', '2026-09-30'), false)
  const dato = { kcal_obj: 2200, guia: 'Comer variado', comidas: [{ titulo: 'Desayuno', kcal: 400, alternativas: ['Fruta'] }], registros: [{ items: [{ nombre: 'Pan', gramos: 50, kcal: 130, prot: 4 }] }], totales: { kcal: 1 } }
  const limpio = paraCliente(dato, true)
  assert.deepEqual(limpio, { guia: 'Comer variado', comidas: [{ titulo: 'Desayuno', alternativas: ['Fruta'] }], registros: [{ items: [{ nombre: 'Pan', gramos: 50 }] }] })
  assert.equal(paraCliente(dato, false), dato)
})

test('plan vigente, validaciones y semana cruzada con el entrenamiento', () => {
  const planes = [{ id: 1, desde: '2026-09-01', hasta: '2026-09-15' }, { id: 2, desde: '2026-09-16', hasta: null }]
  assert.equal(planVigente(planes, '2026-09-10')?.id, 1); assert.equal(planVigente(planes, '2026-09-30')?.id, 2); assert.equal(planVigente(planes, '2026-08-01'), null)
  assert.equal(planNutriSchema.safeParse({ desde: '2026-09-10', hasta: '2026-09-01' }).success, false)
  assert.equal(registroNutriSchema.safeParse({ fecha: '2026-09-30', momento: 'almuerzo', items: [] }).success, false)
  const item = { alimento_id: null, nombre: 'Arroz', gramos: 200, kcal: 260, prot: 5.4, carb: 56, grasa: 0.6 }
  const semana = semanaCruzada('2026-09-28', [{ fecha: '2026-09-28', items: [item, item] }], [{ fecha: '2026-09-28', ua: 420, tonelaje: 5200.4, titulo: 'Pierna' }])
  assert.equal(semana.length, 7)
  assert.deepEqual(semana[0], { fecha: '2026-09-28', registros: 1, kcal: 520, prot: 10.8, carb: 112, grasa: 1.2, ua: 420, tonelaje: 5200, entrenos: ['Pierna'] })
  assert.equal(semana[1].kcal, 0)
})
