import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seriesDesdeAtajo, fechasRepetidas, diasCalendario, lunesDe, planSesionSchema, resumenSeries, serieVacia, etiquetaReps, segundosSerie } from './sesiones.ts'

test('el atajo conserva rango y RIR y crea series independientes', () => {
  const series=seriesDesdeAtajo('4×8-10 @RIR2')!
  assert.equal(series.length,4);assert.equal(series[0].rir_obj,2);assert.equal(series[0].reps_obj,'8-10')
  series[0].kg_obj=60;assert.equal(series[1].kg_obj,null)
  assert.equal(seriesDesdeAtajo('3x5 @RPE8.5')![0].rpe_obj,8.5)
  for(const v of ['48-10','0x8','4x10-8','3x8 @RIR11'])assert.equal(seriesDesdeAtajo(v),null)
})
test('repetir atraviesa meses y años sin corrimiento UTC', () => {
  assert.deepEqual(fechasRepetidas('2026-12-28',3,'2027-01-06'),['2026-12-28','2026-12-31','2027-01-03','2027-01-06'])
  assert.throws(()=>fechasRepetidas('2026-12-28',1,'2026-01-01'))
  assert.throws(()=>fechasRepetidas('2026-01-01',1,'2028-01-01'))
})
test('calendario incluye semanas completas de lunes a domingo', () => {
  const dias=diasCalendario('2026-09-30','mes')
  assert.equal(dias[0],'2026-08-31');assert.equal(dias.at(-1),'2026-10-04');assert.equal(dias.length,35)
  assert.equal(lunesDe('2026-10-04'),'2026-09-28')
  assert.deepEqual(diasCalendario('2026-09-30','semana'),['2026-09-28','2026-09-29','2026-09-30','2026-10-01','2026-10-02','2026-10-03','2026-10-04'])
})
test('un plan rechaza esfuerzos y ejercicios inválidos', () => {
  const plan={titulo:'Pierna',bloques:[{tipo:'fuerza',ejercicios:[{ejercicio_id:1,series:[{reps_obj:'8-10',rir_obj:11}]}]}]}
  assert.equal(planSesionSchema.safeParse(plan).success,false)
  plan.bloques[0].ejercicios[0].series[0].rir_obj=2
  assert.equal(planSesionSchema.safeParse(plan).success,true)
  plan.bloques[0].ejercicios[0].ejercicio_id=-1
  assert.equal(planSesionSchema.safeParse(plan).success,false)
})

test('las prescripciones admiten tiempos, indicaciones y rangos sin perder el texto al guardar', () => {
  const prescripciones = ['8 - 10', '8–10', '30 segundos', '30"', '10 por lado', 'al fallo', '12/10/8', '']
  const plan = { titulo: 'Recovery', bloques: [{ tipo: 'entrada_calor', ejercicios: [{ ejercicio_id: 1, series: prescripciones.map(reps_obj => ({ reps_obj })) }] }] }
  const guardado = planSesionSchema.parse(plan)
  const releido = planSesionSchema.parse(JSON.parse(JSON.stringify(guardado)))
  assert.deepEqual(releido.bloques[0].ejercicios[0].series.map(s => s.reps_obj), prescripciones)
  assert.equal(etiquetaReps('8 - 10'), '8 - 10 reps')
  assert.equal(etiquetaReps('30 segundos'), '30 segundos')
  assert.equal(etiquetaReps('10 por lado'), '10 por lado')
  assert.equal(etiquetaReps('al fallo'), 'al fallo')
  plan.bloques[0].ejercicios[0].series[0].reps_obj = 'a'.repeat(81)
  assert.equal(planSesionSchema.safeParse(plan).success, false)
})
test('una sesión leída de la base se puede reeditar aunque el ejercicio no tenga video', () => {
  // La vista de detalle devuelve null en video_url/video_tipo: editar, copiar o guardar plantilla no puede rechazarla.
  const leida={titulo:'Pierna',bloques:[{tipo:'fuerza',ejercicios:[{ejercicio_id:1,nombre:'Sentadilla',video_url:null,video_tipo:null,series:[{reps_obj:'8'}]}]}]}
  assert.equal(planSesionSchema.safeParse(leida).success,true)
})
test('series y reps rápidas del constructor: ajustar cantidad copia la última y reps comunes', async () => {
  const { ajustarSeries, repsComunes } = await import('./sesiones.ts')
  const base = [{ tipo: 'efectiva' as const, reps_obj: '10', kg_obj: 40, rir_obj: 2, rpe_obj: null, pct_1rm: null, id: 7 }]
  const cuatro = ajustarSeries(base, 4)
  assert.equal(cuatro.length, 4)
  assert.deepEqual([cuatro[3].kg_obj, cuatro[3].reps_obj, cuatro[3].id, cuatro[0].id], [40, '10', undefined, 7])
  assert.equal(ajustarSeries(cuatro, 2).length, 2)
  assert.equal(ajustarSeries(cuatro, 0).length, 1)
  assert.equal(ajustarSeries([], 3).length, 3)
  assert.equal(repsComunes(cuatro), '10')
  assert.equal(repsComunes([...cuatro, { ...cuatro[0], reps_obj: '8' }]), '')
})

test('días elegidos a mano: sin duplicados, ordenados y con el día de la sesión si no eligió ninguno', async () => {
  const { fechasElegidas } = await import('./sesiones.ts')
  assert.deepEqual(fechasElegidas('2026-10-05', ['2026-10-09', '2026-10-05', '2026-10-09', '2026-10-07']), ['2026-10-05', '2026-10-07', '2026-10-09'])
  assert.deepEqual(fechasElegidas('2026-10-05', []), ['2026-10-05'])
  assert.deepEqual(fechasElegidas('2026-10-05'), ['2026-10-05'])
  assert.throws(() => fechasElegidas('2026-10-05', ['2026-13-01']))
})

test('editar una sesion acepta los textos vacios que la base devuelve como null', () => {
  // Es el plan tal cual vuelve de fit_sesiones_detalle: NULL donde el profe no escribio nada.
  const plan = planSesionSchema.parse({ titulo: 'Tren superior', objetivo: null, duracion_plan_min: null, bloques: [{
    tipo: 'fuerza', nombre: null, rondas: null, trabajo_seg: null, pausa_seg: null, notas: null, ejercicios: [{
      ejercicio_id: 7, superserie_grupo: null, descanso_seg: null, tempo: null, notas_profe: null,
      series: [{ tipo: 'efectiva', reps_obj: '10', kg_obj: null, rir_obj: null, rpe_obj: null, pct_1rm: null }] }] }] })
  assert.equal(plan.objetivo, '')
  assert.equal(plan.bloques[0].nombre, ''); assert.equal(plan.bloques[0].rondas, 1)
  const e = plan.bloques[0].ejercicios[0]
  assert.equal(e.tempo, ''); assert.equal(e.notas_profe, ''); assert.equal(e.superserie_grupo, ''); assert.equal(e.descanso_seg, 90)
})

test('el resumen de la tarjeta del constructor', () => {
  const s = (reps: string, kg: number | null = null) => ({ ...serieVacia(), reps_obj: reps, kg_obj: kg })
  assert.equal(resumenSeries({ series: [s('8'), s('8'), s('8'), s('8')] }), '4×8')
  assert.equal(resumenSeries({ series: [s('8-10', 72.5), s('8-10', 72.5), s('8-10', 72.5)] }), '3×8-10 · 72,5 kg')
  assert.equal(resumenSeries({ series: [s('10'), s('8'), s('6')] }), '3 series')
  assert.equal(resumenSeries({ series: [s('')] }, true), 'por tiempo')
  assert.equal(resumenSeries({ series: [s('15')] }, true), '15 reps')
})

test('segundosSerie reconoce las series por tiempo y deja las de reps en null', () => {
  assert.equal(segundosSerie('30 seg'), 30)
  assert.equal(segundosSerie('45 s'), 45)
  assert.equal(segundosSerie('40"'), 40)
  assert.equal(segundosSerie('1 min'), 60)
  assert.equal(segundosSerie('1:30'), 90)
  assert.equal(segundosSerie('8-10'), null)
  assert.equal(segundosSerie('10'), null)
  assert.equal(segundosSerie('al fallo'), null)
  assert.equal(segundosSerie('0 seg'), null)
})
