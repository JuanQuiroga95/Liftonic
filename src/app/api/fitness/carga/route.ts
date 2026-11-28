import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit } from '@/lib/fitness/http'
import { historialCliente } from '@/lib/fitness/historial'
import { volumenPorGrupo, cuadroSemana, evolucion1RM, rankingRpe, type SerieCarga } from '@/lib/fitness/carga'
import { lunesDe } from '@/lib/fitness/sesiones'
import { fechaSchema } from '@/lib/fitness/validacion'
import { addDays } from '@/lib/localDate'

export const dynamic = 'force-dynamic'
// Control de carga de un cliente para el profe. "semana" es cualquier fecha de la semana a mirar.
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const q = req.nextUrl.searchParams
    const c = await clienteAutorizado(s, q.get('cliente_id'))
    const hoy = fechaSchema.parse(q.get('hoy'))
    const lunes = lunesDe(q.get('semana') ? fechaSchema.parse(q.get('semana')) : hoy)
    const h = await historialCliente(getDb(), c.id)
    const series = h.series as SerieCarga[]
    const ejercicios = Array.from(new Map(series.map(x => [x.ejercicio_id, x.ejercicio])))
    return NextResponse.json({
      lunes, sesiones: h.sesiones.filter(s => s.estado === 'hecha' && s.fecha >= lunes && s.fecha <= addDays(lunes, 6)).length,
      grupos: volumenPorGrupo(series, lunes), cuadro: cuadroSemana(series, h.rpes, lunes),
      grupos_prev: volumenPorGrupo(series, addDays(lunes, -7)),
      rpe_ranking: rankingRpe(h.rpes, lunes, addDays(lunes, 6)).slice(0, 10),
      rm1: ejercicios.map(([id, nombre]) => ({ ejercicio_id: id, ejercicio: nombre, puntos: evolucion1RM(series, id) })).filter(e => e.puntos.length > 1),
    })
  } catch (e) { return errorFit(e) }
}
