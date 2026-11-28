import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, errorFit, ErrorFit } from '@/lib/fitness/http'
import { faltaMigracionFit } from '@/lib/fitness/db'

export const dynamic = 'force-dynamic'
// Capacidad máxima de clientes del profe autenticado. Es planificación: no frena altas de clientes.
// null = sin configurar. Siempre se lee y escribe la fila del propio profe (usuario_id de la sesión).
const capacidadSchema = z.object({
  capacidad: z.number().int().min(1).max(10000).nullable(),
  // Para migrar el valor viejo de localStorage: solo se guarda si el servidor no tiene uno.
  solo_si_vacia: z.boolean().default(false),
})
const sinMigrar = (e: unknown): never => { if (faltaMigracionFit(e)) throw new ErrorFit('Falta ejecutar las migraciones de Fitness para guardar la capacidad.', 503); throw e }

export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const rows = await getDb()`SELECT capacidad_max FROM fit_profes WHERE usuario_id=${s.userId}`.catch(sinMigrar)
    if (!rows.length) throw new ErrorFit('Profe no encontrado', 404)
    return NextResponse.json({ capacidad: rows[0].capacidad_max ?? null })
  } catch (e) { return errorFit(e) }
}
export async function PUT(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const d = capacidadSchema.parse(await req.json())
    const sql = getDb()
    const rows = d.solo_si_vacia
      ? await sql`UPDATE fit_profes SET capacidad_max=COALESCE(capacidad_max,${d.capacidad}::int) WHERE usuario_id=${s.userId} RETURNING capacidad_max`.catch(sinMigrar)
      : await sql`UPDATE fit_profes SET capacidad_max=${d.capacidad}::int WHERE usuario_id=${s.userId} RETURNING capacidad_max`.catch(sinMigrar)
    if (!rows.length) throw new ErrorFit('Profe no encontrado', 404)
    return NextResponse.json({ ok: true, capacidad: rows[0].capacidad_max ?? null })
  } catch (e) { return errorFit(e) }
}
