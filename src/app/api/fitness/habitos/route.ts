import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { fechaSchema } from '@/lib/fitness/validacion'
import { habitosSchema } from '@/lib/fitness/seguimiento'
export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req), q = req.nextUrl.searchParams
    const c = await clienteAutorizado(s, q.get('cliente_id'))
    const fecha = fechaSchema.parse(q.get('fecha'))
    const rows = await getDb()`SELECT vasos,sueno::float AS sueno FROM fit_habitos WHERE cliente_id=${c.id} AND fecha=${fecha}::date`
    return NextResponse.json({ habitos: rows[0] || null })
  } catch (e) { return errorFit(e) }
}
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    if (s.rol !== 'cliente_fit') throw new ErrorFit('Solo el cliente puede registrar sus hábitos.', 403)
    const body = await req.json(), c = await clienteAutorizado(s, body.cliente_id), d = habitosSchema.parse(body)
    await getDb()`INSERT INTO fit_habitos(cliente_id,fecha,vasos,sueno) VALUES(${c.id},${d.fecha}::date,${d.vasos},${d.sueno})
      ON CONFLICT(cliente_id,fecha) DO UPDATE SET vasos=EXCLUDED.vasos,sueno=EXCLUDED.sueno`
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
