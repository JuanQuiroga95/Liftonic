import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit } from '@/lib/fitness/http'
import { fechaSchema } from '@/lib/fitness/validacion'

const intervalo = z.object({ desde: fechaSchema, hasta: fechaSchema, motivo: z.enum(['lesión', 'viaje']) })
  .refine(p => p.hasta >= p.desde, 'El fin debe ser igual o posterior al inicio.')

export async function GET(req: NextRequest) {
  try {
    const c = await clienteAutorizado(await sesionFit(req), req.nextUrl.searchParams.get('cliente_id'))
    const [row] = await getDb()`SELECT to_jsonb(c)->'pausas' AS pausas FROM fit_clientes c WHERE id=${c.id}`
    return NextResponse.json({ pausas: row.pausas ?? [], disponible: row.pausas != null })
  } catch (e) { return errorFit(e) }
}

export async function POST(req: NextRequest) {
  try {
    const c = await clienteAutorizado(await sesionFit(req), req.nextUrl.searchParams.get('cliente_id'))
    const p = intervalo.parse(await req.json())
    const valor = JSON.stringify([p])
    const [row] = await getDb()`UPDATE fit_clientes SET pausas=CASE WHEN pausas @> ${valor}::jsonb
      THEN pausas ELSE pausas || ${valor}::jsonb END WHERE id=${c.id} RETURNING pausas`
    return NextResponse.json(row)
  } catch (e) { return errorFit(e) }
}

export async function DELETE(req: NextRequest) {
  try {
    const c = await clienteAutorizado(await sesionFit(req), req.nextUrl.searchParams.get('cliente_id'))
    const p = intervalo.parse(await req.json())
    const [row] = await getDb()`UPDATE fit_clientes SET pausas=COALESCE((SELECT jsonb_agg(v)
      FROM jsonb_array_elements(pausas) v WHERE v <> ${JSON.stringify(p)}::jsonb), '[]') WHERE id=${c.id} RETURNING pausas`
    return NextResponse.json(row)
  } catch (e) { return errorFit(e) }
}
