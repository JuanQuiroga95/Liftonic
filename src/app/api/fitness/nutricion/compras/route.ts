import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, exigirFuncion } from '@/lib/fitness/http'
import { fechaSchema } from '@/lib/fitness/validacion'
import { lunesDe } from '@/lib/fitness/sesiones'
import { addDays } from '@/lib/localDate'
import { listaCompras } from '@/lib/fitness/compras'
export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req), c = await clienteAutorizado(s, req.nextUrl.searchParams.get('cliente_id'))
    await exigirFuncion(c.profe_id, 'nutricion')
    const lunes = lunesDe(fechaSchema.parse(req.nextUrl.searchParams.get('semana')))
    const planes = await getDb()`SELECT desde::text,hasta::text,comidas FROM fit_nutri_planes WHERE cliente_id=${c.id}
      AND desde<=${addDays(lunes, 6)}::date AND (hasta IS NULL OR hasta>=${lunes}::date) ORDER BY desde DESC,id DESC`
    return NextResponse.json({ lunes, ...listaCompras(planes as any[], lunes) })
  } catch (e) { return errorFit(e) }
}
