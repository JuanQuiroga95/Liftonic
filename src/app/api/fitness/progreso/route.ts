import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit } from '@/lib/fitness/http'
import { historialCliente } from '@/lib/fitness/historial'
import { resumenProgreso, resumenSemana } from '@/lib/fitness/logros'
import { zonaDe } from '@/lib/fitness/mapaMuscular'
import { lunesDe } from '@/lib/fitness/sesiones'
import { fechaSchema } from '@/lib/fitness/validacion'

export const dynamic = 'force-dynamic'
// Lo ve el cliente (su progreso) y el profe (desde la ficha). Nada de rankings entre clientes.
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const c = await clienteAutorizado(s, req.nextUrl.searchParams.get('cliente_id'))
    const hoy = fechaSchema.parse(req.nextUrl.searchParams.get('hoy'))
    const h = await historialCliente(getDb(), c.id)
    const grupos: Record<string, number> = {}
    for (const serie of h.series as (typeof h.series[number] & { grupo?: string; tipo?: string })[]) {
      const zona = serie.grupo && zonaDe(serie.grupo, serie.ejercicio)
      if (zona && serie.tipo !== 'aproximacion') grupos[zona] = (grupos[zona] || 0) + 1
    }
    return NextResponse.json({ grupos, ...resumenProgreso(h.sesiones, h.series, hoy), semana: resumenSemana(h.sesiones, h.series, lunesDe(hoy)) })
  } catch (e) { return errorFit(e) }
}
