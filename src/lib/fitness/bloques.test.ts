import { test } from 'node:test'
import assert from 'node:assert/strict'
import { duracionBloqueSeg, fasesTimer, faseEn, modoBloque, mmss, PREPARACION_SEG, resumenBloque, valoresPorTipo } from './bloques.ts'

const circuitoJuan = { tipo: 'circuito' as const, rondas: 4, trabajo_seg: 25, pausa_seg: 20, ciclos: 4, descanso_ciclos_seg: 60 }

test('cardio, entrada en calor y vuelta a la calma admiten intervalos y continuo sin cambiar planes por series', () => {
  for (const tipo of ['cardio', 'entrada_calor', 'vuelta_calma'] as const) {
    assert.equal(modoBloque({ tipo, trabajo_seg: null }), 'series')
    const bloque = { tipo, rondas: 10, trabajo_seg: 30, pausa_seg: 30, ciclos: 1 }
    assert.equal(modoBloque(bloque), 'intervalos')
    assert.equal(duracionBloqueSeg(bloque), 570)
    const fases = fasesTimer(bloque, ['Bici fija'])
    assert.equal(fases.filter(f => f.fase === 'trabajo').length, 10)
    assert.equal(fases.filter(f => f.fase === 'descanso').length, 9)
    assert.match(resumenBloque(bloque), /30" trabajo \/ 30" descanso/)
    const continuo = { ...bloque, rondas: 1, trabajo_seg: 600, pausa_seg: 0 }
    assert.equal(duracionBloqueSeg(continuo), 600)
    assert.equal(fasesTimer(continuo, ['Cinta']).length, 2)
  }
})

test('el tipo decide qué se carga', () => {
  assert.equal(modoBloque({ tipo: 'fuerza', trabajo_seg: 30 }), 'series')
  assert.equal(modoBloque({ tipo: 'circuito', trabajo_seg: null }), 'vueltas')
  assert.equal(modoBloque({ tipo: 'circuito', trabajo_seg: 25 }), 'intervalos')
  assert.equal(modoBloque({ tipo: 'hiit', trabajo_seg: 20 }), 'intervalos')
})

test('la duración cuenta como Timer Plus: 25"/20" × 4 × 4 con 1\' entre ciclos = 13:50 con la preparación', () => {
  const d = duracionBloqueSeg(circuitoJuan)!
  assert.equal(mmss(d + PREPARACION_SEG), '13:50')
})

test('un Tabata clásico dura 3:50', () => {
  const t = { tipo: 'hiit' as const, ...valoresPorTipo('hiit') }
  assert.equal(mmss(duracionBloqueSeg(t)!), '3:50')
})

test('fuerza no tiene timer', () => {
  assert.equal(duracionBloqueSeg({ tipo: 'fuerza', ...valoresPorTipo('fuerza') }), null)
  assert.deepEqual(fasesTimer({ tipo: 'fuerza', ...valoresPorTipo('fuerza') }, ['Sentadilla']), [])
  assert.equal(resumenBloque({ tipo: 'fuerza', ...valoresPorTipo('fuerza') }), '')
})

test('las fases rotan los ejercicios y suman la duración', () => {
  const fases = fasesTimer(circuitoJuan, ['A', 'B', 'C', 'D'])
  assert.equal(fases[0].fase, 'preparacion')
  assert.equal(fases.reduce((s, f) => s + f.seg, 0), duracionBloqueSeg(circuitoJuan)! + PREPARACION_SEG)
  const trabajos = fases.filter(f => f.fase === 'trabajo')
  assert.equal(trabajos.length, 16)
  assert.deepEqual(trabajos.slice(0, 5).map(f => f.ejercicio), ['A', 'B', 'C', 'D', 'A'])
  assert.equal(fases.filter(f => f.fase === 'descanso_ciclo').length, 3)
})

test('EMOM: un intervalo por minuto', () => {
  const fases = fasesTimer({ tipo: 'emom', ...valoresPorTipo('emom') }, ['Burpees', 'Swing'])
  assert.equal(fases.length, 11)
  assert.equal(fases[2].ejercicio, 'Swing')
})

test('faseEn ubica el timer en el tiempo', () => {
  const fases = fasesTimer(circuitoJuan, ['A'])
  assert.deepEqual(faseEn(fases, 0), { i: 0, restante: 10 })
  assert.deepEqual(faseEn(fases, 12), { i: 1, restante: 23 })
  assert.equal(faseEn(fases, 10_000), null)
})
