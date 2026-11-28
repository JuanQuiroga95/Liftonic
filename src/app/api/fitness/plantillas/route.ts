import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { planSesionSchema } from '@/lib/fitness/sesiones'
import { fechaSchema, idSchema } from '@/lib/fitness/validacion'
import { addDays } from '@/lib/localDate'
import { z } from 'zod'
import { avisarCambios } from '@/lib/fitness/historial'

export const dynamic = 'force-dynamic'
const entrada = z.object({ dia: z.number().int().min(0).max(365), hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().default(null), plan: planSesionSchema })
export async function GET(req: NextRequest) {
  try { const s = await sesionFit(req, true); const sql = getDb(); const plantillas = await sql`SELECT id,nombre,sesiones FROM fit_plantillas WHERE profe_id=${s.userId} ORDER BY nombre`; return NextResponse.json({ plantillas }) } catch (e) { return errorFit(e) }
}
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const d = z.object({ nombre: z.string().trim().min(1).max(150), sesiones: z.array(entrada).min(1).max(100) }).parse(await req.json())
    const sql = getDb()
    // El plan se valida también al aplicar: una plantilla no concede acceso a ejercicios ajenos.
    const rows = await sql`INSERT INTO fit_plantillas(profe_id,gym_id,nombre,sesiones)
      SELECT usuario_id,gym_id,${d.nombre},${JSON.stringify(d.sesiones)}::jsonb FROM fit_profes WHERE usuario_id=${s.userId} RETURNING id`
    return NextResponse.json({ ok: true, id: rows[0].id }, { status: 201 })
  } catch (e) { return errorFit(e) }
}
export async function DELETE(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const d = z.object({ id: idSchema }).parse(await req.json())
    const rows = await getDb()`DELETE FROM fit_plantillas WHERE id=${d.id} AND profe_id=${s.userId} RETURNING id`
    if (!rows.length) throw new ErrorFit('Plantilla no encontrada', 404)
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
export async function PUT(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const d = z.object({ id: idSchema, fecha: fechaSchema, cliente_ids: z.array(idSchema).min(1).max(100) }).parse(await req.json())
    for (const id of new Set(d.cliente_ids)) await clienteAutorizado(s, id)
    const sql = getDb()
    const rows = await sql`SELECT sesiones FROM fit_plantillas WHERE id=${d.id} AND profe_id=${s.userId}`
    if (!rows.length) throw new ErrorFit('Plantilla no encontrada', 404)
    const sesiones = z.array(entrada).parse(rows[0].sesiones)
    if (sesiones.length * d.cliente_ids.length > 200) throw new ErrorFit('Aplicá la plantilla a menos clientes por vez (hasta 200 sesiones por tanda).')
    const result = await sql.transaction(Array.from(new Set(d.cliente_ids)).flatMap(id => sesiones.map(p => sql`SELECT fit_guardar_sesion_v2(${s.userId},${id},${addDays(d.fecha,p.dia)}::date,${p.hora}::time,${JSON.stringify(p.plan)}::jsonb) AS id`)))
    await avisarCambios(Array.from(new Set(d.cliente_ids)))
    return NextResponse.json({ ok: true, ids: result.map(r => r[0].id) })
  } catch (e) { return errorFit(e) }
}
