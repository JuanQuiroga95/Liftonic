import { test } from 'node:test'
import assert from 'node:assert/strict'
import { srpe, cargaInterna, esEfectiva, seriesPorGrupo, cuadroSemana, evolucion1RM, rankingRpe, banda, type SerieCarga } from './carga.ts'

// Semana de ejemplo (lunes 28/9 a domingo 4/10), con cada número calculado a mano en los comentarios.
const sesiones = [
  { id: 1, fecha: '2026-09-21', estado: 'hecha', rpe_sesion: 6, duracion_real_min: 50 },   // 300 UA semana anterior
  { id: 2, fecha: '2026-09-28', estado: 'hecha', rpe_sesion: 7, duracion_real_min: 60 },   // 420
  { id: 3, fecha: '2026-09-30', estado: 'hecha', rpe_sesion: 8, duracion_real_min: 50 },   // 400
  { id: 4, fecha: '2026-10-02', estado: 'hecha', rpe_sesion: 6, duracion_real_min: 45 },   // 270
  { id: 5, fecha: '2026-10-03', estado: 'salteada', rpe_sesion: null, duracion_real_min: null },
]
const sent = (sesion_id: number, fecha: string, kg: number, reps: number, rir: number | null, tipo = 'efectiva'): SerieCarga =>
  ({ sesion_id, fecha, ejercicio_id: 1, ejercicio: 'Sentadilla', grupo: 'Cuádriceps', secundarios: ['Glúteos', 'Isquiotibiales'], kg, reps, rir, tipo })
const banca = (kg: number, reps: number, rir: number | null): SerieCarga =>
  ({ sesion_id: 3, fecha: '2026-09-30', ejercicio_id: 2, ejercicio: 'Press banca', grupo: 'Pecho', secundarios: ['Tríceps', 'Deltoides'], kg, reps, rir, tipo: 'efectiva' })
const series = [
  sent(1, '2026-09-21', 90, 5, null), sent(1, '2026-09-21', 90, 5, null), sent(1, '2026-09-21', 90, 5, null), // 1350 kg
  sent(2, '2026-09-28', 40, 10, null, 'aproximacion'), sent(2, '2026-09-28', 100, 5, 2), sent(2, '2026-09-28', 100, 5, 3), sent(2, '2026-09-28', 100, 5, 5),
  banca(60, 8, 2), banca(60, 8, 2), banca(60, 8, 2),
]

test('carga interna: sRPE, total semanal, variación y monotonía verificados a mano', () => {
  assert.equal(srpe(sesiones[1]), 420); assert.equal(srpe(sesiones[4]), 0)
  const { semanas } = cargaInterna(sesiones, '2026-10-04', 2)
  const [anterior, actual] = semanas
  assert.equal(anterior.cargaTotal, 300); assert.equal(actual.cargaTotal, 1090)
  assert.equal(actual.sesiones, 3)
  assert.equal(actual.cambio, 263.3) // (1090 − 300) / 300
  // Días: 420, 0, 400, 0, 270, 0, 0 → media 155,7; desvío poblacional √(239.573 / 7) = 185,0
  // → monotonía 155,7 / 185,0 = 0,84; strain 1090 × 0,84 = 916.
  assert.equal(actual.cargaMedia, 155.7); assert.equal(actual.desvio, 185)
  assert.equal(actual.monotonia, 0.84); assert.equal(actual.strain, 916)
})

test('series efectivas por grupo: aproximación y RIR > 4 no cuentan, el secundario vale 0,5', () => {
  assert.equal(esEfectiva({ tipo: 'aproximacion', rir: 0 }), false)
  assert.equal(esEfectiva({ tipo: 'efectiva', rir: 5 }), false)
  assert.equal(esEfectiva({ tipo: 'drop', rir: null }), true)
  assert.deepEqual(seriesPorGrupo(series, '2026-09-28'), [
    { grupo: 'Pecho', series: 3, banda: 'bajo' }, { grupo: 'Cuádriceps', series: 2, banda: 'bajo' },
    { grupo: 'Deltoides', series: 1.5, banda: 'bajo' }, { grupo: 'Tríceps', series: 1.5, banda: 'bajo' },
    { grupo: 'Glúteos', series: 1, banda: 'bajo' }, { grupo: 'Isquiotibiales', series: 1, banda: 'bajo' },
  ])
  assert.equal(banda(14), 'optimo'); assert.equal(banda(22), 'alto')
})

test('cuadro por ejercicio: tonelaje, 1RM, %1RM, RIR y comparación con la semana anterior', () => {
  const rpes = [{ sesion_id: 2, fecha: '2026-09-28', ejercicio_id: 1, ejercicio: 'Sentadilla', rpe: 8 }]
  // Ordenado por grupo muscular: Cuádriceps antes que Pecho.
  const [sentadilla, banc] = cuadroSemana(series, rpes, '2026-09-28')
  assert.equal(banc.ejercicio, 'Press banca')
  // 400 + 500 + 500 + 500
  assert.equal(sentadilla.tonelaje, 1900); assert.equal(sentadilla.tonelaje_prev, 1350); assert.equal(sentadilla.cambio, 40.7)
  assert.equal(sentadilla.series_efectivas, 2); assert.equal(sentadilla.series_totales, 4); assert.equal(sentadilla.reps, 25)
  // 100 × 5 @RIR5 → 10 reps al fallo → 100 × 36 / 27 = 133,3 (el mejor de la semana y del historial)
  assert.equal(sentadilla.rm1, 133.3)
  assert.equal(sentadilla.pct_1rm, 75) // 100 / 133,3
  assert.equal(sentadilla.rir_medio, 3.3) // (2 + 3 + 5) / 3
  assert.equal(sentadilla.rpe, 8); assert.equal(sentadilla.kg_max, 100)
  assert.equal(banc.tonelaje, 1440); assert.equal(banc.cambio, null)
})

test('evolución del 1RM y ranking de lo que más costó', () => {
  assert.deepEqual(evolucion1RM(series, 1), [{ fecha: '2026-09-21', rm1: 101.3 }, { fecha: '2026-09-28', rm1: 133.3 }])
  const rpes = [{ sesion_id: 2, fecha: '2026-09-28', ejercicio_id: 1, ejercicio: 'Sentadilla', rpe: 8 }, { sesion_id: 3, fecha: '2026-09-30', ejercicio_id: 2, ejercicio: 'Press banca', rpe: 9 }, { sesion_id: 1, fecha: '2026-09-21', ejercicio_id: 1, ejercicio: 'Sentadilla', rpe: 10 }]
  assert.deepEqual(rankingRpe(rpes, '2026-09-28', '2026-10-04').map(r => r.ejercicio), ['Press banca', 'Sentadilla'])
})
