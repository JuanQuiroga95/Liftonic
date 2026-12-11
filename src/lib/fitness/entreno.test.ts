import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registroSchema, sesionAtrasada, sesionParaHoy, textoUltimaVez, duracionMin, sugerencia, progreso, tonelaje, descansoRestante } from './entreno.ts'

const s = (id: number, fecha: string, estado = 'planificada', extra = {}) => ({ id, fecha, hora: null, estado, ...extra }) as any

test('hoy muestra la del día; si no hay, la que quedó sin hacer esta semana; si no, la próxima; nunca una hecha', () => {
  // 2026-09-30 es miércoles: la del martes 29 se ofrece para recuperarla antes que la del viernes.
  assert.equal(sesionParaHoy([s(1, '2026-09-29'), s(2, '2026-10-02'), s(3, '2026-09-30', 'hecha')], '2026-09-30')?.id, 1)
  // Una de la semana pasada ya no se ofrece, ni una salteada o hecha de esta semana.
  assert.equal(sesionParaHoy([s(1, '2026-09-25'), s(8, '2026-09-28', 'salteada'), s(9, '2026-09-29', 'hecha'), s(2, '2026-10-02')], '2026-09-30')?.id, 2)
  // Con sesión hoy, manda la de hoy; la atrasada queda para el aviso.
  assert.equal(sesionParaHoy([s(1, '2026-09-28'), s(10, '2026-09-30')], '2026-09-30')?.id, 10)
  assert.equal(sesionAtrasada([s(11, '2026-09-29'), s(1, '2026-09-28'), s(10, '2026-09-30')], '2026-09-30')?.id, 1)
  // El lunes no hay días anteriores en la semana.
  assert.equal(sesionAtrasada([s(1, '2026-09-27')], '2026-09-28'), null)
  assert.equal(sesionParaHoy([s(4, '2026-09-30'), s(5, '2026-09-30', 'planificada', { inicio_at: '2026-09-30T10:00:00Z' })], '2026-09-30')?.id, 5)
  // Una salteada de hoy se puede recuperar; una salteada futura no se ofrece.
  assert.equal(sesionParaHoy([s(6, '2026-09-30', 'salteada')], '2026-09-30')?.id, 6)
  assert.equal(sesionParaHoy([s(7, '2026-10-01', 'salteada')], '2026-09-30'), null)
})

test('el registro rechaza series repetidas, RPE fuera de escala y kilos negativos', () => {
  const base = { sesion_id: 1, inicio_at: '2026-09-30T10:00:00.000Z', series: [], rpe_ejercicios: [] }
  assert.equal(registroSchema.safeParse(base).success, true)
  const serie = { serie_plan_id: 3, reps: 8, kg: 60, rir: 2, hecha_at: '2026-09-30T10:05:00.000Z' }
  assert.equal(registroSchema.safeParse({ ...base, series: [serie, serie] }).success, false)
  assert.equal(registroSchema.safeParse({ ...base, series: [{ ...serie, kg: -1 }] }).success, false)
  assert.equal(registroSchema.safeParse({ ...base, rpe_ejercicios: [{ sesion_ejercicio_id: 1, rpe: 11 }] }).success, false)
  assert.equal(registroSchema.safeParse({ ...base, fin: { rpe_sesion: 8, duracion_real_min: 0 } }).success, false)
  // El día en que la terminó viaja con el cierre; los registros viejos sin fecha siguen valiendo.
  assert.equal(registroSchema.safeParse({ ...base, fin: { rpe_sesion: 8, duracion_real_min: 50, fecha: '2026-10-01' } }).success, true)
  assert.equal(registroSchema.safeParse({ ...base, fin: { rpe_sesion: 8, duracion_real_min: 50 } }).success, true)
  assert.equal(registroSchema.safeParse({ ...base, fin: { rpe_sesion: 8, duracion_real_min: 50, fecha: '1/10' } }).success, false)
})

test('referencias y sugerencias para cargar una serie en dos toques', () => {
  assert.equal(textoUltimaVez({ ejercicio_id: 1, kg: 62.5, reps: 8, fecha: '2026-09-20' }), 'La última vez: 62,5 kg × 8')
  assert.equal(textoUltimaVez({ ejercicio_id: 1, kg: 60, reps: 10, fecha: '2026-12-05', series: [{ kg: 60, reps: 10 }, { kg: 60, reps: 10 }, { kg: 60, reps: 8 }] }), 'La última vez (5 dic): 60 kg × 10 · 10 · 8')
  assert.equal(textoUltimaVez({ ejercicio_id: 1, kg: 65, reps: 6, fecha: '2026-12-05', series: [{ kg: 60, reps: 10 }, { kg: 62.5, reps: 8 }, { kg: 65, reps: 6 }] }), 'La última vez (5 dic): 60×10 · 62,5×8 · 65×6 kg')
  assert.equal(textoUltimaVez(null), 'Primera vez con este ejercicio')
  assert.deepEqual(sugerencia({ kg_obj: null, reps_obj: '8-10' }, { ejercicio_id: 1, kg: 60, reps: 8, fecha: '' }), { kg: 60, reps: 10 })
  assert.deepEqual(sugerencia({ kg_obj: 70, reps_obj: '5' }), { kg: 70, reps: 5 })
  assert.deepEqual(sugerencia({ kg_obj: 70, reps_obj: '8 – 10' }), { kg: 70, reps: 10 })
  assert.deepEqual(sugerencia({ kg_obj: 70, reps_obj: '12 reps' }), { kg: 70, reps: 12 })
  for (const reps_obj of ['30 s', '30"', '1:30', 'al fallo', '10 por lado']) {
    assert.equal(sugerencia({ kg_obj: null, reps_obj }).reps, 0)
  }
})

test('duración, progreso, tonelaje y descanso', () => {
  const t0 = Date.parse('2026-09-30T10:00:00Z')
  assert.equal(duracionMin('2026-09-30T10:00:00Z', t0 + 54.6 * 60000), 55)
  assert.equal(duracionMin('2026-09-30T10:00:00Z', t0), 1)
  assert.equal(duracionMin('2026-09-29T10:00:00Z', t0), 720)
  const plan = { bloques: [{ ejercicios: [{ series: [{ id: 1 }, { id: 2 }] }, { series: [{ id: 3 }] }] }] } as any
  const hechas = [{ serie_plan_id: 1, reps: 8, kg: 60 }, { serie_plan_id: 3, reps: 10, kg: 20 }] as any
  assert.deepEqual(progreso(plan, hechas), { total: 3, hechas: 2, pct: 67 })
  assert.equal(tonelaje(hechas), 680)
  assert.equal(descansoRestante(t0 + 30500, t0), 31)
  assert.equal(descansoRestante(t0 - 1000, t0), 0)
  assert.equal(descansoRestante(null, t0), 0)
})

test('al marcar una serie arranca el descanso entre series, y al completar el ejercicio el de entre ejercicios', async () => {
  const { descansoAlMarcar, llevaAvisoPrevio } = await import('./entreno.ts')
  const ej = { descanso_seg: 90, descanso_post_seg: 180, series: [{ id: 1 }, { id: 2 }] }
  assert.deepEqual(descansoAlMarcar(ej, new Set([1]), true), { seg: 90, tipo: 'serie' })
  assert.deepEqual(descansoAlMarcar(ej, new Set([1, 2]), true), { seg: 180, tipo: 'ejercicio' })
  // Último ejercicio de la sesión: se termina, no hay a qué descansar.
  assert.equal(descansoAlMarcar(ej, new Set([1, 2]), false), null)
  // Sesiones viejas o sin cargar: entre ejercicios vale lo mismo que entre series.
  assert.deepEqual(descansoAlMarcar({ ...ej, descanso_post_seg: null }, new Set([1, 2]), true), { seg: 90, tipo: 'ejercicio' })
  assert.equal(descansoAlMarcar({ ...ej, descanso_post_seg: 0 }, new Set([1, 2]), true), null)
  assert.equal(descansoAlMarcar({ ...ej, descanso_seg: 0 }, new Set([1]), true), null)
  assert.equal(llevaAvisoPrevio(90), true); assert.equal(llevaAvisoPrevio(12), false)
})
