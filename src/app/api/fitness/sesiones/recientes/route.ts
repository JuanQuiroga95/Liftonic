import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit } from '@/lib/fitness/http'
import { fechaSchema } from '@/lib/fitness/validacion'
import { semanaAnterior } from '@/lib/fitness/variedad'

export const dynamic = 'force-dynamic'

// GET ?cliente_id=&fecha=&excluir= — los ejercicios que el cliente tuvo en los
// 7 días antes de esa fecha, con hasta 3 variantes de cada uno: mismo músculo
// principal y mismo patrón, que no haya usado esa semana. Una sola consulta: se
// pide al abrir el constructor, no por cada ejercicio que se suma.
// Las salteadas no cuentan: lo que no hizo se puede volver a programar.
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const q = req.nextUrl.searchParams
    const c = await clienteAutorizado(s, q.get('cliente_id'))
    const { desde, hasta } = semanaAnterior(fechaSchema.parse(q.get('fecha')))
    const excluir = Number(q.get('excluir')) || 0
    const sql = getDb()
    const recientes = await sql`
      WITH usados AS (
        SELECT e.ejercicio_id, x.nombre, x.patron, x.grupo_muscular_principal, MAX(s.fecha)::text AS fecha
        FROM fit_sesiones s
        JOIN fit_sesion_bloques b ON b.sesion_id = s.id
        JOIN fit_sesion_ejercicios e ON e.bloque_id = b.id
        JOIN fit_ejercicios x ON x.id = e.ejercicio_id
        WHERE s.cliente_id = ${c.id} AND s.fecha BETWEEN ${desde}::date AND ${hasta}::date
          AND s.id <> ${excluir} AND s.estado <> 'salteada'
        GROUP BY e.ejercicio_id, x.nombre, x.patron, x.grupo_muscular_principal
      )
      SELECT u.ejercicio_id::int, u.nombre, u.fecha,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id', v.id, 'nombre', v.nombre, 'video_url', v.video_url, 'video_tipo', v.video_tipo))
          FROM (SELECT v.id, v.nombre, v.video_url, v.video_tipo FROM fit_ejercicios v
            WHERE v.id <> u.ejercicio_id AND v.grupo_muscular_principal = u.grupo_muscular_principal
              AND (u.patron = 'otro' OR v.patron = u.patron)
              AND (v.profe_id IS NULL OR v.profe_id = ${s.userId})
              AND NOT EXISTS (SELECT 1 FROM fit_ejercicios_ocultos o WHERE o.ejercicio_id = v.id AND o.profe_id = ${s.userId})
              AND NOT EXISTS (SELECT 1 FROM usados w WHERE w.ejercicio_id = v.id)
            ORDER BY (v.profe_id IS NOT NULL) DESC, v.nombre LIMIT 3) v), '[]'::jsonb) AS variantes
      FROM usados u ORDER BY u.fecha`
    return NextResponse.json({ recientes })
  } catch (e) { return errorFit(e) }
}
