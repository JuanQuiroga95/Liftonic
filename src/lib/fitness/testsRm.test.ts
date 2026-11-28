import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { PGlite } from '@electric-sql/pglite'
import { ZodError } from 'zod'
import * as validacion from './validacion.ts'
import * as testsRm from './testsRm.ts'
const { estimarRm, cargasPorcentaje, ultimosPorEjercicio, FIT_TESTS_RM_SCHEMA } = testsRm
const require = createRequire(import.meta.url), ts = require('typescript')
const { NextRequest, NextResponse } = require('next/server')

test('estimación: 1 rep es el peso, Brzycki hasta 10, Epley hasta 30, y más allá no se inventa', () => {
  assert.equal(estimarRm(100, 1), 100)
  assert.equal(estimarRm(70, 8), 86.9)       // 70 × 36 / 29
  assert.equal(estimarRm(100, 5), 112.5)
  assert.equal(estimarRm(50, 20), 83.3)      // 50 × (1 + 20/30)
  assert.equal(estimarRm(50, 31), null)
  assert.equal(estimarRm(0, 5), null); assert.equal(estimarRm(60, 0), null); assert.equal(estimarRm(60, 2.5), null)
})

test('cargas por porcentaje redondeadas a 0,5 kg', () => {
  assert.deepEqual(cargasPorcentaje(86.9, [90, 75]), [{ pct: 90, kg: 78 }, { pct: 75, kg: 65 }])
})

test('resumen por ejercicio: último RM, cambio contra el anterior, pendientes afuera', () => {
  const t = (id: number, ej: number, fecha: string | null, rm: number | null) => ({ id, ejercicio_id: ej, ejercicio: ej === 1 ? 'Press banca' : 'Sentadilla', kg: 70, reps: rm ? 8 : null, rm_estimado: rm, nota: null, asignado_el: '2026-09-01', realizado_el: fecha })
  const r = ultimosPorEjercicio([t(1, 1, '2026-09-01', 80), t(2, 1, '2026-10-01', 86.9), t(3, 1, null, null), t(4, 2, '2026-09-15', 120)])
  assert.equal(r.length, 2)
  const banca = r.find(x => x.ejercicio_id === 1)!
  assert.equal(banca.ultimo.id, 2); assert.equal(banca.cambio, 6.9); assert.equal(banca.historial.length, 2)
  assert.equal(r.find(x => x.ejercicio_id === 2)!.cambio, null)
})

// ── API real sobre PGlite ────────────────────────────────────────────────────
class ErrorFit extends Error { status: number; constructor(m: string, status = 400) { super(m); this.status = status } }
async function montar(db: PGlite, sesion: { rol: string; userId: number }) {
  const code = ts.transpileModule(readFileSync(new URL('../../app/api/fitness/tests-rm/route.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const mod = { exports: {} as any }
  const resolver = (id: string): any => {
    if (id === '@/lib/fitness/sql') return { getDb: () => (strings: TemplateStringsArray, ...values: any[]) => db.query(strings.reduce((s, part, i) => s + (i ? `$${i}` : '') + part, ''), values).then(r => r.rows) }
    if (id === '@/lib/fitness/http') return {
      ErrorFit,
      sesionFit: async (_req: any, soloProfe = false) => { if (soloProfe && sesion.rol !== 'profe_fit') throw new ErrorFit('No autorizado', 403); return sesion },
      // Igual que la real: el cliente solo llega a su propia ficha; el profe, a las de sus clientes.
      clienteAutorizado: async (s: any, cid: any) => {
        const r = s.rol === 'cliente_fit'
          ? await db.query('SELECT id FROM fit_clientes WHERE usuario_id=$1', [s.userId])
          : await db.query('SELECT id FROM fit_clientes WHERE id=$1 AND profe_id=$2', [Number(cid), s.userId])
        if (!r.rows.length || (s.rol === 'cliente_fit' && cid && Number(cid) !== (r.rows[0] as any).id)) throw new ErrorFit('No autorizado', 403)
        return r.rows[0]
      },
      errorFit: (e: any) => e instanceof ErrorFit ? NextResponse.json({ error: e.message }, { status: e.status }) : e instanceof ZodError ? NextResponse.json({ error: 'Datos inválidos' }, { status: 400 }) : (() => { throw e })(),
    }
    if (id === '@/lib/fitness/db') return { faltaMigracionFit: (e: any) => ['42P01', '42703', '42883'].includes(e?.code) }
    if (id === '@/lib/fitness/validacion') return validacion
    if (id === '@/lib/fitness/testsRm') return testsRm
    return require(id)
  }
  new Function('require', 'module', 'exports', code)(resolver, mod, mod.exports)
  return mod.exports
}
const pedir = (metodo: string, body?: unknown, qs = '') => new NextRequest(`https://test.local/api/fitness/tests-rm${qs}`, { method: metodo, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } })

test('API: el profe asigna, el cliente carga sus reps una vez, y nadie toca lo de otro', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      CREATE TABLE usuarios(id int PRIMARY KEY);
      CREATE TABLE fit_profes(usuario_id int PRIMARY KEY);
      CREATE TABLE fit_clientes(id int PRIMARY KEY, usuario_id int, profe_id int, gym_id int);
      CREATE TABLE fit_ejercicios(id int PRIMARY KEY, nombre text, profe_id int);
      INSERT INTO usuarios VALUES(10),(20),(1),(3); INSERT INTO fit_profes VALUES(10),(20);
      INSERT INTO fit_clientes VALUES(1,1,10,null),(3,3,20,null);
      INSERT INTO fit_ejercicios VALUES(100,'Press banca',null),(200,'Ejercicio privado de B',20);
    `)
    for (let i = 0; i < 2; i++) for (const q of FIT_TESTS_RM_SCHEMA) await db.exec(q)   // repetible
    const profeA = await montar(db, { rol: 'profe_fit', userId: 10 })
    const profeB = await montar(db, { rol: 'profe_fit', userId: 20 })
    const ana = await montar(db, { rol: 'cliente_fit', userId: 1 })
    const deB = await montar(db, { rol: 'cliente_fit', userId: 3 })

    const res = await profeA.POST(pedir('POST', { cliente_id: 1, ejercicio_id: 100, kg: 70 }))
    assert.equal(res.status, 201)
    const { id } = await res.json()
    // Ejercicio privado de otro profe, cliente ajeno, peso inválido
    assert.equal((await profeA.POST(pedir('POST', { cliente_id: 1, ejercicio_id: 200, kg: 70 }))).status, 404)
    assert.equal((await profeA.POST(pedir('POST', { cliente_id: 3, ejercicio_id: 100, kg: 70 }))).status, 403)
    assert.equal((await profeA.POST(pedir('POST', { cliente_id: 1, ejercicio_id: 100, kg: 0 }))).status, 400)
    // El cliente no puede asignar ni borrar
    assert.equal((await ana.POST(pedir('POST', { cliente_id: 1, ejercicio_id: 100, kg: 70 }))).status, 403)
    assert.equal((await ana.DELETE(pedir('DELETE', undefined, `?id=${id}`))).status, 403)

    // Otro cliente y otro profe no pueden cargar el resultado: responde como inexistente
    assert.equal((await deB.PATCH(pedir('PATCH', { id, reps: 8 }))).status, 404)
    assert.equal((await profeB.PATCH(pedir('PATCH', { id, reps: 8 }))).status, 404)

    const ok = await ana.PATCH(pedir('PATCH', { id, reps: 8, fecha: '2026-10-02' }))
    assert.equal(ok.status, 200)
    const { test: hecho } = await ok.json()
    assert.equal(hecho.rm_estimado, 86.9); assert.equal(hecho.realizado_el, '2026-10-02')
    // Una vez cargado, el cliente no lo pisa; el profe sí puede corregirlo
    assert.equal((await ana.PATCH(pedir('PATCH', { id, reps: 12 }))).status, 409)
    const corr = await (await profeA.PATCH(pedir('PATCH', { id, reps: 10, fecha: '2026-10-02' }))).json()
    assert.equal(corr.test.rm_estimado, 93.3)
    // Más de 30 reps: se guarda sin estimación
    const { id: id2 } = await (await profeA.POST(pedir('POST', { cliente_id: 1, ejercicio_id: 100, kg: 20 }))).json()
    assert.equal((await (await ana.PATCH(pedir('PATCH', { id: id2, reps: 40 }))).json()).test.rm_estimado, null)

    // Listados: cada uno ve lo suyo
    const lista = await (await ana.GET(pedir('GET'))).json()
    assert.equal(lista.disponible, true); assert.equal(lista.tests.length, 2); assert.equal(lista.tests[0].ejercicio, 'Press banca')
    assert.equal((await (await deB.GET(pedir('GET'))).json()).tests.length, 0)
    assert.equal((await profeB.GET(pedir('GET', undefined, '?cliente_id=1'))).status, 403)
    assert.equal((await profeB.DELETE(pedir('DELETE', undefined, `?id=${id}`))).status, 404)
    assert.equal((await profeA.DELETE(pedir('DELETE', undefined, `?id=${id}`))).status, 200)
  } finally { await db.close() }
})

test('API: sin la migración, el listado responde vacío y no disponible en vez de romper', async () => {
  const db = new PGlite()
  try {
    await db.exec(`CREATE TABLE fit_clientes(id int PRIMARY KEY, usuario_id int, profe_id int, gym_id int); INSERT INTO fit_clientes VALUES(1,1,10,null)`)
    const r = await (await (await montar(db, { rol: 'profe_fit', userId: 10 })).GET(pedir('GET', undefined, '?cliente_id=1'))).json()
    assert.deepEqual(r, { tests: [], disponible: false })
  } finally { await db.close() }
})
