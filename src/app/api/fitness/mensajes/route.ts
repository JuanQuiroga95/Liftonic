import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit } from '@/lib/fitness/http'
import { mensajeSchema } from '@/lib/fitness/seguimiento'
export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req), c = await clienteAutorizado(s, req.nextUrl.searchParams.get('cliente_id'))
    const mensajes = await getDb()`SELECT id,texto,creado_at::text,autor_id=${s.userId} AS propio FROM fit_mensajes
      WHERE cliente_id=${c.id} AND profe_id=${c.profe_id} ORDER BY id DESC LIMIT 100`
    return NextResponse.json({ mensajes: mensajes.reverse() })
  } catch (e) { return errorFit(e) }
}
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req), body = await req.json()
    const c = await clienteAutorizado(s, body.cliente_id), d = mensajeSchema.parse(body)
    await getDb()`INSERT INTO fit_mensajes(cliente_id,profe_id,autor_id,texto) VALUES(${c.id},${c.profe_id},${s.userId},${d.texto})`
    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (e) { return errorFit(e) }
}
