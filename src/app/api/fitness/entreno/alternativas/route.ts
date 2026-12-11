import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { idSchema } from '@/lib/fitness/validacion'

export const dynamic = 'force-dynamic'

// "Máquina ocupada": ejercicios que reemplazan al de la sesión sin romper el plan. Primero
// los del mismo patrón y grupo muscular, después los del mismo patrón, después los del mismo
// grupo. Solo de la biblioteca común o la del profe del alumno.
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    if (s.rol !== 'cliente_fit') throw new ErrorFit('Solo el alumno cambia ejercicios desde el entrenamiento.', 403)
    const c = await clienteAutorizado(s, null)
    const sesionEjercicioId = idSchema.parse(req.nextUrl.searchParams.get('sesion_ejercicio_id'))
    const sql = getDb()
    const [actual] = await sql`SELECT x.id,x.patron,x.grupo_muscular_principal AS grupo,x.equipamiento
      FROM fit_sesion_ejercicios e JOIN fit_sesion_bloques b ON b.id=e.bloque_id JOIN fit_sesiones s ON s.id=b.sesion_id
      JOIN fit_ejercicios x ON x.id=e.ejercicio_id WHERE e.id=${sesionEjercicioId} AND s.cliente_id=${c.id}`
    if (!actual) throw new ErrorFit('Ejercicio no encontrado', 404)
    const alternativas = await sql`SELECT x.id,x.nombre,x.equipamiento,x.grupo_muscular_principal AS grupo,x.video_url,x.video_tipo,
        (x.patron IS NOT DISTINCT FROM ${actual.patron}::text) AS mismo_patron
      FROM fit_ejercicios x
      WHERE x.id<>${actual.id} AND (x.profe_id IS NULL OR x.profe_id=${c.profe_id})
        AND ((${actual.patron}::text IS NOT NULL AND x.patron=${actual.patron}::text)
          OR (${actual.grupo}::text IS NOT NULL AND x.grupo_muscular_principal=${actual.grupo}::text))
      ORDER BY (x.patron IS NOT DISTINCT FROM ${actual.patron}::text AND x.grupo_muscular_principal IS NOT DISTINCT FROM ${actual.grupo}::text) DESC,
        (x.patron IS NOT DISTINCT FROM ${actual.patron}::text) DESC, (x.equipamiento IS DISTINCT FROM ${actual.equipamiento}::text) DESC, x.nombre
      LIMIT 20`
    return NextResponse.json({ alternativas })
  } catch (e) { return errorFit(e) }
}
