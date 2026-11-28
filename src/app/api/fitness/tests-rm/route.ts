import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { faltaMigracionFit } from '@/lib/fitness/db'
import { fechaSchema, idSchema } from '@/lib/fitness/validacion'
import { asignarTestSchema, estimarRm, resultadoTestSchema } from '@/lib/fitness/testsRm'

export const dynamic = 'force-dynamic'
const sinMigrar = (e: unknown): never => { if (faltaMigracionFit(e)) throw new ErrorFit('Falta ejecutar las migraciones de Fitness para usar los tests de RM.', 503); throw e }

// Los tests de un cliente. El profe ve los de sus clientes; el cliente, los suyos.
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const c = await clienteAutorizado(s, req.nextUrl.searchParams.get('cliente_id'))
    const tests = await getDb()`SELECT t.id,t.ejercicio_id,x.nombre AS ejercicio,t.kg::float AS kg,t.reps,t.rm_estimado::float AS rm_estimado,t.nota,
        t.asignado_el::text AS asignado_el,t.realizado_el::text AS realizado_el
      FROM fit_tests_rm t JOIN fit_ejercicios x ON x.id=t.ejercicio_id WHERE t.cliente_id=${c.id}
      ORDER BY t.realizado_el DESC NULLS FIRST,t.id DESC`
      .catch(e => { if (faltaMigracionFit(e)) return null; throw e })
    return NextResponse.json({ tests: tests ?? [], disponible: tests !== null })
  } catch (e) { return errorFit(e) }
}
// El profe asigna: ejercicio de su biblioteca (propio o de la base) y el peso a levantar.
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const d = asignarTestSchema.parse(await req.json())
    const c = await clienteAutorizado(s, d.cliente_id)
    const rows = await getDb()`INSERT INTO fit_tests_rm(cliente_id,profe_id,gym_id,ejercicio_id,kg,nota)
      SELECT cl.id,${s.userId},cl.gym_id,x.id,${d.kg},${d.nota || null} FROM fit_clientes cl, fit_ejercicios x
      WHERE cl.id=${c.id} AND cl.profe_id=${s.userId} AND x.id=${d.ejercicio_id} AND (x.profe_id IS NULL OR x.profe_id=${s.userId}) RETURNING id`
      .catch(sinMigrar)
    if (!rows.length) throw new ErrorFit('Ejercicio no encontrado en tu biblioteca.', 404)
    return NextResponse.json({ ok: true, id: rows[0].id }, { status: 201 })
  } catch (e) { return errorFit(e) }
}
// Cargar las repeticiones logradas. El cliente solo responde sus tests pendientes; el profe puede
// cargarlo (si lo tomó en persona) o corregirlo. El RM lo calcula siempre el servidor.
export async function PATCH(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const body = await req.json()
    const d = resultadoTestSchema.parse(body)
    const fecha = body?.fecha === undefined ? new Date().toISOString().slice(0, 10) : fechaSchema.parse(body.fecha)
    const sql = getDb()
    const rows = await sql`SELECT t.id,t.kg::float AS kg,t.cliente_id,t.profe_id,t.realizado_el FROM fit_tests_rm t WHERE t.id=${d.id}`.catch(sinMigrar)
    const t = rows[0]
    if (!t) throw new ErrorFit('Test no encontrado', 404)
    // Autorización: el cliente del test (o su profe). Un id ajeno responde como inexistente.
    const c = await clienteAutorizado(s, s.rol === 'cliente_fit' ? null : t.cliente_id).catch(() => null)
    if (!c || c.id !== t.cliente_id || (s.rol === 'profe_fit' && t.profe_id !== s.userId)) throw new ErrorFit('Test no encontrado', 404)
    if (s.rol === 'cliente_fit' && t.realizado_el) throw new ErrorFit('Ya cargaste este test. Si hay un error, pedile a tu profe que lo corrija.', 409)
    const rm = estimarRm(t.kg, d.reps)
    const act = await sql`UPDATE fit_tests_rm SET reps=${d.reps},rm_estimado=${rm},realizado_el=${fecha}::date,cargado_por=${s.userId}
      WHERE id=${d.id} RETURNING id,reps,rm_estimado::float AS rm_estimado,realizado_el::text AS realizado_el`
    return NextResponse.json({ ok: true, test: act[0] })
  } catch (e) { return errorFit(e) }
}
export async function DELETE(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const id = idSchema.parse(req.nextUrl.searchParams.get('id'))
    const rows = await getDb()`DELETE FROM fit_tests_rm WHERE id=${id} AND profe_id=${s.userId} RETURNING id`.catch(sinMigrar)
    if (!rows.length) throw new ErrorFit('Test no encontrado', 404)
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
