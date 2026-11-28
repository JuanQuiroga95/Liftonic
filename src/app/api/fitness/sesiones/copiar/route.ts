import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { planSesionSchema } from '@/lib/fitness/sesiones'
import { fechaSchema, idSchema } from '@/lib/fitness/validacion'
import { addDays, diasEntreFechas } from '@/lib/localDate'
import { z } from 'zod'
import { avisarCambios } from '@/lib/fitness/historial'

export const dynamic = 'force-dynamic'
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    // Varios destinos: la misma selección se pega en cada uno. Las copias no quedan unidas como rutina.
    const d = z.object({ ids: z.array(idSchema).min(1).max(100), fecha_origen: fechaSchema, fecha_destino: fechaSchema, fechas_destino: z.array(fechaSchema).max(60).optional() }).parse(await req.json())
    const destinos = Array.from(new Set(d.fechas_destino?.length ? d.fechas_destino : [d.fecha_destino]))
    const sql = getDb()
    const rows = await sql`SELECT *,fecha::text,hora::text FROM fit_sesiones_detalle WHERE id=ANY(${d.ids}::int[]) AND profe_id=${s.userId} ORDER BY fit_sesiones_detalle.fecha,fit_sesiones_detalle.id`
    if (rows.length !== new Set(d.ids).size) throw new ErrorFit('Alguna sesión no está disponible.', 403)
    for (const id of new Set(rows.map(r => r.cliente_id))) await clienteAutorizado(s, id)
    if (rows.some(r => r.fecha < d.fecha_origen)) throw new ErrorFit('El origen debe ser anterior o igual a las sesiones que copiás.')
    if (rows.length * destinos.length > 200) throw new ErrorFit('Dividí la copia en tandas de hasta 200 sesiones.')
    const result = await sql.transaction(destinos.flatMap(destino => rows.map(r => sql`SELECT fit_guardar_sesion_v2(${s.userId},${r.cliente_id},
      ${addDays(destino, diasEntreFechas(d.fecha_origen, r.fecha))}::date,${r.hora}::time,${JSON.stringify(planSesionSchema.parse(r))}::jsonb) AS id`)))
    await avisarCambios(Array.from(new Set(rows.map(r => r.cliente_id))))
    return NextResponse.json({ ok: true, ids: result.map(r => r[0].id) }, { status: 201 })
  } catch (e) { return errorFit(e) }
}
