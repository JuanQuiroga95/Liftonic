import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, errorFit, exigirFuncion } from '@/lib/fitness/http'
import { planNutriSchema } from '@/lib/fitness/nutricion'

export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const plantillas = await getDb()`SELECT id,nombre,datos FROM fit_nutri_plantillas WHERE profe_id=${s.userId} ORDER BY nombre`
    return NextResponse.json({ plantillas })
  } catch (e) { return errorFit(e) }
}
export async function DELETE(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const id = z.coerce.number().int().positive().parse((await req.json())?.id)
    const rows = await getDb()`DELETE FROM fit_nutri_plantillas WHERE id=${id} AND profe_id=${s.userId} RETURNING id`
    if (!rows.length) return NextResponse.json({ error: 'Plantilla no encontrada' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
// La plantilla guarda objetivos y comidas; las fechas se eligen al aplicarla a cada cliente.
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    await exigirFuncion(s.userId, 'nutricion')
    const body = await req.json()
    const nombre = z.string().trim().min(1).max(150).parse(body?.nombre)
    const datos = planNutriSchema.parse({ ...body?.datos, desde: '2000-01-01', hasta: null })
    const rows = await getDb()`INSERT INTO fit_nutri_plantillas(profe_id,gym_id,nombre,datos) SELECT usuario_id,gym_id,${nombre},${JSON.stringify(datos)}::jsonb
      FROM fit_profes WHERE usuario_id=${s.userId} RETURNING id`
    return NextResponse.json({ ok: true, id: rows[0].id }, { status: 201 })
  } catch (e) { return errorFit(e) }
}
