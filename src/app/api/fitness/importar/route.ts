import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { leerHistorial } from '@/lib/fitness/importarHistorial'
import { nombreNormalizado } from '@/lib/fitness/validacion'

export async function POST(req: NextRequest) {
  try {
    const c = await clienteAutorizado(await sesionFit(req), req.nextUrl.searchParams.get('cliente_id'))
    const d = z.object({ csv: z.string().min(1).max(3000000), unidad: z.enum(['kg','lb']), confirmar: z.boolean() }).parse(await req.json())
    let datos
    try { datos = leerHistorial(d.csv, d.unidad) } catch (e) { throw new ErrorFit((e as Error).message) }
    const resumen = { origen: datos.origen, sesiones: datos.sesiones.length, series: datos.series }
    if (!d.confirmar) return NextResponse.json(resumen)
    const sesiones = datos.sesiones.map(s => ({ ...s, series: s.series.map(r => ({ ...r, normalizado: nombreNormalizado(r.ejercicio) })) }))
    const [row] = await getDb()`SELECT fit_importar_historial(${c.id},${c.profe_id},${JSON.stringify(sesiones)}::jsonb) AS nuevas`
    return NextResponse.json({ ...resumen, nuevas: row.nuevas })
  } catch (e) { return errorFit(e) }
}
