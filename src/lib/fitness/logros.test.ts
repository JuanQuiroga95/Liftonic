import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rachas, adherencia, records, medallas, equivalencia, resumenSemana, textoRecord, type SerieHist } from './logros.ts'
import { rm1 } from './fuerza.ts'
import { avisosDelMomento, avisoProfe, variante, PREFS_FIT_DEFECTO } from './avisos.ts'

const ses = (id: number, fecha: string, estado = 'hecha') => ({ id, fecha, estado })
const serie = (sesion_id: number, fecha: string, kg: number, reps: number, rir: number | null = null, ejercicio_id = 1): SerieHist =>
  ({ sesion_id, fecha, ejercicio_id, ejercicio: ejercicio_id === 1 ? 'Sentadilla' : 'Press banca', kg, reps, rir })

test('la racha cuenta semanas cumplidas, no días corridos', () => {
  // Semanas del 7, 14 y 21 de septiembre completas; 28/9 en curso con el lunes hecho y el jueves por venir.
  const s = [ses(1, '2026-09-07'), ses(2, '2026-09-10'), ses(3, '2026-09-14'), ses(4, '2026-09-21'), ses(5, '2026-09-24'), ses(6, '2026-09-28'), ses(7, '2026-10-01', 'planificada')]
  assert.deepEqual([rachas(s, '2026-09-30').actual, rachas(s, '2026-09-30').maxima], [3, 3])
  // Faltar a una sesión ya pasada de la semana en curso corta la racha aunque la semana no terminó.
  assert.equal(rachas([...s.slice(0, 6), ses(8, '2026-09-29', 'salteada')], '2026-09-30').actual, 0)
  // Una semana sin nada planificado (vacaciones) no corta.
  assert.equal(rachas([ses(1, '2026-09-07'), ses(2, '2026-09-21')], '2026-09-30').actual, 2)
  // Al completar la semana en curso, suma.
  assert.equal(rachas([...s.slice(0, 6), ses(7, '2026-10-01')], '2026-10-01').actual, 4)
  assert.equal(rachas([ses(1, '2026-09-07'), ses(2, '2026-09-14', 'salteada'), ses(3, '2026-09-21')], '2026-09-30').maxima, 1)
})

test('adherencia de 28 días: la sesión de hoy todavía no cuenta en contra', () => {
  assert.equal(adherencia([ses(1, '2026-09-20'), ses(2, '2026-09-22', 'salteada'), ses(3, '2026-09-30', 'planificada'), ses(4, '2026-08-01', 'salteada')], '2026-09-30'), 50)
  assert.equal(adherencia([], '2026-09-30'), null)
})

test('1RM estimado usa reps al fallo (reps + RIR)', () => {
  assert.equal(rm1(100, 1), 100)
  assert.equal(rm1(100, 5), 112.5)
  assert.equal(rm1(100, 5, 2), rm1(100, 7))
  assert.equal(rm1(60, 12), 84)
  assert.equal(rm1(0, 5), null); assert.equal(rm1(20, 31), null)
})

test('récords: la primera vez es la base y por sesión se festeja una sola cosa', () => {
  const h = [serie(1, '2026-09-01', 60, 8), serie(1, '2026-09-01', 60, 8),
    serie(2, '2026-09-04', 60, 10), // más reps con el mismo peso: sube el 1RM estimado
    serie(3, '2026-09-08', 65, 6), serie(3, '2026-09-08', 60, 11), // más kilos gana sobre más reps
    serie(4, '2026-09-11', 50, 12), // más reps con un peso nuevo no es récord de reps
    serie(5, '2026-09-15', 40, 5, null, 2)]
  const r = records(h)
  assert.deepEqual(r.map(x => [x.sesion_id, x.tipo, x.valor]), [[2, '1rm', 80], [3, 'kg', 65]])
  assert.equal(textoRecord(r[1]), 'Nuevo récord en Sentadilla: 65 kg')
  assert.deepEqual(records([serie(1, '2026-09-01', 60, 8, 2), serie(2, '2026-09-02', 60, 9, 0)]).map(x => x.tipo), ['reps'])
})

test('medallas con la fecha en que se ganaron', () => {
  const sesiones = Array.from({ length: 10 }, (_, i) => ses(i + 1, `2026-09-${String(i + 1).padStart(2, '0')}`))
  const series = sesiones.map(s => serie(s.id, s.fecha, 100, 10 + s.id))
  const m = medallas(sesiones, series, '2026-09-30')
  const fecha = (c: string) => m.find(x => x.codigo === c)?.fecha
  assert.equal(fecha('primera_sesion'), '2026-09-01')
  assert.equal(fecha('sesiones_10'), '2026-09-10')
  assert.equal(fecha('toneladas_10'), '2026-09-08') // 1100+…+1700 = 9.800; el octavo día pasa los 10.000
  assert.equal(fecha('primer_record'), '2026-09-02')
  assert.equal(fecha('racha_4'), undefined) // son dos semanas calendario
  const cuatro = [ses(1, '2026-09-07'), ses(2, '2026-09-14'), ses(3, '2026-09-21'), ses(4, '2026-09-23'), ses(5, '2026-09-24')]
  assert.equal(medallas([...cuatro, ses(6, '2026-08-31')], [], '2026-09-30').find(x => x.codigo === 'racha_4')?.fecha, '2026-09-24')
})

test('equivalencias divertidas y resumen semanal', () => {
  assert.equal(equivalencia(50), null)
  assert.equal(equivalencia(1500), 'un auto')
  assert.equal(equivalencia(4800), '3,2 autos')
  assert.equal(equivalencia(130000), '11 colectivos')
  assert.deepEqual(resumenSemana([ses(1, '2026-09-28'), ses(2, '2026-09-30'), ses(3, '2026-10-05')], [serie(1, '2026-09-28', 50, 10), serie(3, '2026-10-05', 99, 1)], '2026-09-28'), { dias: 2, kg: 500, records: 0, porDia: [500, 0, 0, 0, 0, 0, 0] })
})

test('push: recordatorio, rescate una vez, resumen del domingo y preferencias', () => {
  const base = { hoy: '2026-09-30', esDomingo: false, prefs: PREFS_FIT_DEFECTO, sesionHoy: { titulo: 'Pierna A', estado: 'planificada' } }
  assert.match(avisosDelMomento({ ...base, ahora: '08:00' })[0].body, /Pierna A|hoy/)
  assert.equal(avisosDelMomento({ ...base, ahora: '08:30' }).length, 0)
  assert.equal(avisosDelMomento({ ...base, ahora: '19:00' })[0].tipo, 'fit_rescate')
  assert.equal(avisosDelMomento({ ...base, ahora: '19:00', sesionHoy: { titulo: 'Pierna A', estado: 'hecha' } }).length, 0)
  assert.equal(avisosDelMomento({ ...base, ahora: '08:00', prefs: { ...PREFS_FIT_DEFECTO, push: false } }).length, 0)
  const dom = avisosDelMomento({ ...base, esDomingo: true, sesionHoy: null, ahora: '20:00', semana: { dias: 3, kg: 12500, records: 1 } })
  assert.equal(dom[0].body, '3 días entrenados · 12500 kg · 1 récord 🏆')
  assert.equal(variante('recordatorio', '2026-09-30', { t: 'X' }), variante('recordatorio', '2026-09-30', { t: 'X' }))
  assert.match(avisoProfe({ cliente: 'Ana', titulo: 'Pierna', rpe: 9, comentario: 'Me dolió la rodilla' }).title, /⚠️ Ana terminó con RPE 9/)
})
