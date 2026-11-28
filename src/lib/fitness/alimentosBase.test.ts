import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ALIMENTOS_BASE } from './alimentosBase.ts'

test('la base no repite nombres: la migración inserta por nombre y el repetido se perdería', () => {
  const vistos = new Set<string>()
  for (const [nombre] of ALIMENTOS_BASE) {
    assert.ok(!vistos.has(nombre.toLowerCase()), nombre)
    vistos.add(nombre.toLowerCase())
  }
})

// Atwater (4/4/9) con margen por fibra y redondeo; las bebidas con alcohol suman 7 kcal/g que no
// figuran en los macros. Atrapa errores de tipeo en la tabla, no valida la fuente.
test('las kcal de cada alimento cierran con sus macros y las porciones son válidas', () => {
  const conAlcohol = /^(Cerveza$|Vino |Espumante|Sidra|Fernet|Gin tonic|Whisky)/
  for (const [nombre, kcal, prot, carb, grasa, porciones] of ALIMENTOS_BASE) {
    assert.ok(porciones.length > 0 && porciones.every(([d, g]) => d && g > 0), nombre)
    if (conAlcohol.test(nombre)) continue
    const estimadas = 4 * prot + 4 * carb + 9 * grasa
    assert.ok(Math.abs(kcal - estimadas) <= kcal * 0.2 + 15, `${nombre}: ${kcal} kcal vs ${estimadas} por macros`)
  }
})
