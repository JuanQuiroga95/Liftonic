import { test } from 'node:test'
import assert from 'node:assert/strict'
import { REGIONES, ZONAS, zonaDe, grupoDeZona, volumenPorMusculo, estadoMusculo, type GruposEjercicio } from './mapaMuscular.ts'

const serie = (tipo = 'efectiva') => ({ tipo, reps_obj: '8', kg_obj: null, rir_obj: null, rpe_obj: null, pct_1rm: null }) as any
const ej = (id: number, nombre: string, series: number, aprox = 0) => ({ ejercicio_id: id, nombre, series: [...Array(aprox)].map(() => serie('aproximacion')).concat([...Array(series)].map(() => serie())) }) as any
const bloque = (ejercicios: any[], extra = {}) => ({ tipo: 'fuerza', ejercicios, ...extra }) as any
const GRUPOS = new Map<number, GruposEjercicio>([
  [1, { principal: 'Pecho', secundarios: ['Tríceps', 'Deltoides'] }],
  [2, { principal: 'Pecho', secundarios: ['Deltoides'] }],
  [3, { principal: 'Tríceps', secundarios: [] }],
  [4, { principal: 'Deltoides', secundarios: ['Tríceps'] }],
])

test('cada músculo de la biblioteca tiene su forma en el cuerpo', () => {
  for (const m of ZONAS) assert.ok(REGIONES.some(r => r.musculo === m), `falta ${m}`)
  assert.ok(REGIONES.every(r => /^M[\d.,\sC-]+Z$/.test(r.d)))
})

test('el ejemplo del profe: cuatro de pecho se pasan, tríceps y hombro quedan cortos', () => {
  // 4 ejercicios de pecho a 3 series = 12; 2 de tríceps y 2 de hombro a 1 serie cada uno = 2.
  const v = volumenPorMusculo({ bloques: [bloque([ej(1, 'Press banca', 3), ej(2, 'Aperturas', 3), ej(1, 'Press banca', 3), ej(2, 'Aperturas', 3), ej(3, 'Extensión', 1), ej(3, 'Extensión', 1), ej(4, 'Press militar', 1), ej(4, 'Press militar', 1)])] }, GRUPOS)
  assert.equal(v.get('Pecho')!.series, 12)
  assert.equal(estadoMusculo(v.get('Pecho')!.series), 'excesivo')
  assert.equal(estadoMusculo(v.get('Tríceps')!.series), 'insuficiente')
  assert.equal(estadoMusculo(v.get('Deltoides')!.series), 'insuficiente')
  // Lo secundario se informa pero no pinta.
  assert.equal(v.get('Tríceps')!.secundarias, 8)
  assert.deepEqual(v.get('Pecho')!.ejercicios, ['Press banca', 'Aperturas'])
})

test('las aproximaciones no cuentan y un circuito por vueltas multiplica', () => {
  const v = volumenPorMusculo({ bloques: [bloque([ej(3, 'Extensión', 2, 2)]), bloque([ej(3, 'Fondos', 1)], { tipo: 'circuito', trabajo_seg: null, ciclos: 3 })] }, GRUPOS)
  assert.equal(v.get('Tríceps')!.series, 5)
})

test('un ejercicio sin grupo conocido no suma; sin series no hay estado', () => {
  assert.equal(volumenPorMusculo({ bloques: [bloque([ej(99, 'Otro', 4)])] }, GRUPOS).size, 0)
  assert.equal(estadoMusculo(0), null)
  assert.equal(estadoMusculo(7), 'optimo')
  assert.equal(estadoMusculo(15, 'semana'), 'optimo')
  assert.equal(estadoMusculo(22, 'semana'), 'excesivo')
})

test('la espalda se parte en zona alta, media y baja; adelante la canilla es el tibial', () => {
  assert.equal(zonaDe('Espalda', 'Encogimientos con barra'), 'Espalda alta')
  assert.equal(zonaDe('Espalda', 'Jalón al pecho'), 'Espalda media')
  assert.equal(zonaDe('Espalda', 'Remo con barra'), 'Espalda media')
  assert.equal(zonaDe('Espalda', 'Hiperextensiones'), 'Espalda baja')
  assert.equal(zonaDe('Gemelos', 'Elevación de tibiales'), 'Tibiales')
  assert.equal(zonaDe('Gemelos', 'Gemelos de pie'), 'Gemelos')
  assert.equal(zonaDe('Cuerpo completo'), null)
  assert.equal(grupoDeZona('Espalda media'), 'Espalda')
  assert.equal(grupoDeZona('Pecho'), 'Pecho')
  const g = new Map<number, GruposEjercicio>([[7, { principal: 'Espalda', secundarios: ['Bíceps'] }]])
  const v = volumenPorMusculo({ bloques: [bloque([ej(7, 'Jalón al pecho', 4), ej(7, 'Encogimientos', 3)])] }, g)
  assert.equal(v.get('Espalda media')!.series, 4)
  assert.equal(v.get('Espalda alta')!.series, 3)
  assert.equal(v.has('Espalda'), false)
  assert.ok(!REGIONES.some(r => r.vista === 'frente' && r.musculo === 'Gemelos'))
})
