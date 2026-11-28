import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { evaluacionSchema, revisionSchema } from '@/lib/fitness/evaluaciones'
import { idSchema } from '@/lib/fitness/validacion'
import { faltaMigracionFit } from '@/lib/fitness/db'

export const dynamic = 'force-dynamic'
// Las carga el profe; el cliente ve las suyas (incluidas sus fotos de progreso, que no salen de acá).
// La revisión (pendiente/revisada, quién y cuándo) solo la ve el profe.
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const c = await clienteAutorizado(s, req.nextUrl.searchParams.get('cliente_id'))
    const sql = getDb()
    const sinRevision = () => sql`SELECT id,fecha::text AS fecha,peso_kg::float AS peso_kg,grasa_pct::float AS grasa_pct,masa_magra_kg::float AS masa_magra_kg,
      perimetros,tests,fotos,notas FROM fit_evaluaciones WHERE cliente_id=${c.id} ORDER BY fecha DESC,id DESC`
    if (s.rol !== 'profe_fit') return NextResponse.json({ evaluaciones: await sinRevision(), revision_disponible: false })
    // Entre el deploy y /api/run_migrations las columnas de revisión todavía no existen.
    let revisionDisponible = true
    const rows = await sql`SELECT e.id,e.fecha::text AS fecha,e.peso_kg::float AS peso_kg,e.grasa_pct::float AS grasa_pct,e.masa_magra_kg::float AS masa_magra_kg,
        e.perimetros,e.tests,e.fotos,e.notas,e.revision,e.revisada_at,u.nombre AS revisada_por_nombre
      FROM fit_evaluaciones e LEFT JOIN usuarios u ON u.id=e.revisada_por WHERE e.cliente_id=${c.id} ORDER BY e.fecha DESC,e.id DESC`
      .catch(e => { if (!faltaMigracionFit(e)) throw e; revisionDisponible = false; return sinRevision() })
    return NextResponse.json({ evaluaciones: rows, revision_disponible: revisionDisponible })
  } catch (e) { return errorFit(e) }
}
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const body = await req.json()
    const c = await clienteAutorizado(s, body?.cliente_id)
    const d = evaluacionSchema.parse(body)
    const sql = getDb()
    const perimetros = JSON.stringify(d.perimetros), tests = JSON.stringify(d.tests), fotos = JSON.stringify(d.fotos)
    // Las nuevas nacen pendientes de revisión. Sin la migración se guardan igual, sin estado.
    const rows = await sql`INSERT INTO fit_evaluaciones(cliente_id,profe_id,gym_id,fecha,peso_kg,grasa_pct,masa_magra_kg,perimetros,tests,fotos,notas,revision)
      SELECT ${c.id},${s.userId},gym_id,${d.fecha}::date,${d.peso_kg},${d.grasa_pct},${d.masa_magra_kg},${perimetros}::jsonb,
        ${tests}::jsonb,${fotos}::jsonb,${d.notas},'pendiente' FROM fit_clientes WHERE id=${c.id} RETURNING id`
      .catch(e => {
        if (!faltaMigracionFit(e)) throw e
        return sql`INSERT INTO fit_evaluaciones(cliente_id,profe_id,gym_id,fecha,peso_kg,grasa_pct,masa_magra_kg,perimetros,tests,fotos,notas)
          SELECT ${c.id},${s.userId},gym_id,${d.fecha}::date,${d.peso_kg},${d.grasa_pct},${d.masa_magra_kg},${perimetros}::jsonb,
            ${tests}::jsonb,${fotos}::jsonb,${d.notas} FROM fit_clientes WHERE id=${c.id} RETURNING id`
      })
    return NextResponse.json({ ok: true, id: rows[0].id }, { status: 201 })
  } catch (e) { return errorFit(e) }
}
// Marcar una evaluación como pendiente o revisada. Solo el profe dueño del cliente, y queda quién y cuándo.
export async function PATCH(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const d = revisionSchema.parse(await req.json())
    const revisada = d.revision === 'revisada'
    const rows = await getDb()`UPDATE fit_evaluaciones e SET revision=${d.revision},
        revisada_por=${revisada ? s.userId : null}::int,revisada_at=${revisada ? new Date().toISOString() : null}::timestamptz
      FROM fit_clientes c WHERE e.id=${d.id} AND e.profe_id=${s.userId} AND c.id=e.cliente_id AND c.profe_id=${s.userId}
      RETURNING e.id,e.revision,e.revisada_at`
      .catch(e => { if (faltaMigracionFit(e)) throw new ErrorFit('Falta ejecutar las migraciones de Fitness para revisar evaluaciones.', 503); throw e })
    if (!rows.length) throw new ErrorFit('Evaluación no encontrada', 404)
    return NextResponse.json({ ok: true, evaluacion: rows[0] })
  } catch (e) { return errorFit(e) }
}
export async function DELETE(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const id = idSchema.parse(req.nextUrl.searchParams.get('id'))
    const rows = await getDb()`DELETE FROM fit_evaluaciones WHERE id=${id} AND profe_id=${s.userId} RETURNING id`
    if (!rows.length) throw new ErrorFit('Evaluación no encontrada', 404)
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
