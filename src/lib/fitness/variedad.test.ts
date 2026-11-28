import { test } from 'node:test'
import assert from 'node:assert/strict'
import { repetidosDeLaSemana, semanaAnterior } from './variedad.ts'

const v = (id: number, nombre: string) => ({ id, nombre, video_url: null, video_tipo: null })

test('la semana anterior son los 7 días antes de la sesión, cruzando el mes', () => {
  assert.deepEqual(semanaAnterior('2026-11-03'), { desde: '2026-10-27', hasta: '2026-11-02' })
})

test('avisa una vez por ejercicio repetido, en el orden de la sesión', () => {
  const plan = { bloques: [{ ejercicios: [{ ejercicio_id: 5 }, { ejercicio_id: 9 }] }, { ejercicios: [{ ejercicio_id: 5 }, { ejercicio_id: 2 }] }] }
  const recientes = [
    { ejercicio_id: 2, nombre: 'Remo', fecha: '2026-10-20', variantes: [] },
    { ejercicio_id: 5, nombre: 'Sentadilla', fecha: '2026-10-22', variantes: [] },
    { ejercicio_id: 7, nombre: 'Plancha', fecha: '2026-10-21', variantes: [] },
  ]
  assert.deepEqual(repetidosDeLaSemana(plan, recientes).map(r => r.nombre), ['Sentadilla', 'Remo'])
})

test('no ofrece como variante algo que ya está en la sesión', () => {
  const plan = { bloques: [{ ejercicios: [{ ejercicio_id: 5 }, { ejercicio_id: 6 }] }] }
  const recientes = [{ ejercicio_id: 5, nombre: 'Sentadilla', fecha: '2026-10-22', variantes: [v(6, 'Prensa'), v(8, 'Búlgara')] }]
  assert.deepEqual(repetidosDeLaSemana(plan, recientes)[0].variantes.map(x => x.nombre), ['Búlgara'])
})
