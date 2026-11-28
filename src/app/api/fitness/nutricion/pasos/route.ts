import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit, exigirFuncion } from '@/lib/fitness/http'
import { pasosSchema } from '@/lib/fitness/metaNutri'
import { leerPasos } from '@/lib/fitness/perfilNutriDb'
import { fechaSchema } from '@/lib/fitness/validacion'
import { todayLocal, addDays } from '@/lib/localDate'

export const dynamic = 'force-dynamic'
// Pasos del día cargados a mano por el cliente. Si un día no los carga, vale su actividad habitual del test.
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const q = req.nextUrl.searchParams
    const c = await clienteAutorizado(s, q.get('cliente_id'))
    await exigirFuncion(c.profe_id, 'contador')
    return NextResponse.json({ pasos: await leerPasos(c.id, fechaSchema.parse(q.get('desde')), fechaSchema.parse(q.get('hasta'))) })
  } catch (e) { return errorFit(e) }
}
export async function PUT(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const c = await clienteAutorizado(s, null)
    await exigirFuncion(c.profe_id, 'contador')
    const body = await req.json()
    const fecha = fechaSchema.parse(body?.fecha), pasos = pasosSchema.parse(body?.pasos)
    // Un día de margen por la zona horaria del celu; el futuro no se carga.
    if (fecha > addDays(todayLocal(), 1)) throw new ErrorFit('No se pueden cargar pasos de un día que todavía no pasó.')
    await getDb()`INSERT INTO fit_pasos(cliente_id,fecha,pasos) VALUES(${c.id},${fecha}::date,${pasos})
      ON CONFLICT(cliente_id,fecha) DO UPDATE SET pasos=EXCLUDED.pasos, updated_at=NOW()`
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
export async function DELETE(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const c = await clienteAutorizado(s, null)
    await getDb()`DELETE FROM fit_pasos WHERE cliente_id=${c.id} AND fecha=${fechaSchema.parse(req.nextUrl.searchParams.get('fecha'))}::date`
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
