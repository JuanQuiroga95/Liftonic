import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cuestionarioSchema, validarRespuestas, resumenRespuestas, CUESTIONARIOS_SUGERIDOS } from './cuestionarios.ts'

test('los cuestionarios sugeridos validan con el esquema', () => {
  for (const q of CUESTIONARIOS_SUGERIDOS) assert.doesNotThrow(() => cuestionarioSchema.parse(q), q.titulo)
})

test('respuestas: tipo, rango y obligatorias', () => {
  const [q] = CUESTIONARIOS_SUGERIDOS
  const ok = validarRespuestas(q.preguntas, { p1: 7, p2: 4, p3: true, p4: 'El tiempo' })
  assert.deepEqual(ok, { p1: 7, p2: 4, p3: true, p4: 'El tiempo', p5: null })
  assert.throws(() => validarRespuestas(q.preguntas, { p1: 11, p2: 4, p3: true, p4: 'El tiempo' }), /va de 1 a 10/)
  assert.throws(() => validarRespuestas(q.preguntas, { p1: 5, p2: 4, p3: 'si', p4: 'El tiempo' }), /sí o no/)
  assert.throws(() => validarRespuestas(q.preguntas, { p1: 5, p2: 4, p3: true, p4: 'Otra cosa' }), /Elegí una/)
  assert.throws(() => validarRespuestas(q.preguntas, { p2: 4, p3: true, p4: 'El tiempo' }), /Falta responder/)
})

test('resumen: promedio, serie, cambio por cliente, sí/no y opciones', () => {
  const [q] = CUESTIONARIOS_SUGERIDOS
  const envios = [
    { cliente_id: 1, cliente: 'Ana', respondido_at: '2026-10-01T10:00:00Z', respuestas: { p1: 6, p2: 3, p3: true, p4: 'El tiempo', p5: 'Bien' } },
    { cliente_id: 2, cliente: 'Beto', respondido_at: '2026-10-01T12:00:00Z', respuestas: { p1: 8, p2: 5, p3: false, p4: 'El tiempo', p5: null } },
    { cliente_id: 1, cliente: 'Ana', respondido_at: '2026-10-08T10:00:00Z', respuestas: { p1: 9, p2: 4, p3: true, p4: 'El cansancio', p5: 'Cansada' } },
  ]
  const r: any = resumenRespuestas(q.preguntas, envios as any)
  assert.equal(r.p1.promedio, 7.7)
  assert.deepEqual(r.p1.serie, [{ fecha: '2026-10-01', promedio: 7 }, { fecha: '2026-10-08', promedio: 9 }])
  assert.deepEqual(r.p1.porCliente.find((c: any) => c.cliente === 'Ana'), { cliente: 'Ana', ultimo: 9, cambio: 3 })
  assert.equal(r.p2.distribucion.length, 5)
  assert.deepEqual([r.p3.si, r.p3.no, r.p3.pctSi], [2, 1, 67])
  assert.equal(r.p4.conteo.find((c: any) => c.opcion === 'El tiempo').n, 2)
  assert.equal(r.p5.ultimas[0].texto, 'Cansada')
})
