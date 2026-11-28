import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { anamnesisSchema } from '@/lib/fitness/anamnesis'
import { sesionFit, clienteAutorizado, errorFit } from '@/lib/fitness/http'

export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const c = await clienteAutorizado(s, req.nextUrl.searchParams.get('cliente_id'))
    const sql = getDb()
    const historial = await sql`SELECT id, datos, is_active, created_at::text FROM fit_anamnesis
      WHERE cliente_id=${c.id} AND profe_id=${c.profe_id} ORDER BY created_at DESC, id DESC`
    return NextResponse.json({ historial })
  } catch (e) { return errorFit(e) }
}
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const body = await req.json()
    const c = await clienteAutorizado(s, body.cliente_id)
    const datos = anamnesisSchema.parse(body.datos)
    const sql = getDb()
    // El lock serializa dos envíos simultáneos; nunca quedan dos formularios activos.
    await sql.transaction([
      sql`SELECT id FROM fit_clientes WHERE id=${c.id} AND profe_id=${c.profe_id} FOR UPDATE`,
      sql`UPDATE fit_anamnesis SET is_active=false WHERE cliente_id=${c.id} AND profe_id=${c.profe_id} AND is_active`,
      sql`INSERT INTO fit_anamnesis(cliente_id,profe_id,gym_id,datos)
        SELECT id,profe_id,gym_id,${JSON.stringify(datos)}::jsonb FROM fit_clientes WHERE id=${c.id} AND profe_id=${c.profe_id}`,
    ])
    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (e) { return errorFit(e) }
}
