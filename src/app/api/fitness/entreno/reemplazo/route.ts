import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { idSchema } from '@/lib/fitness/validacion'

export const dynamic = 'force-dynamic'

// "Máquina ocupada": el alumno cambia un ejercicio solo en la sesión de hoy. La fila de la
// sesión pasa a apuntar al nuevo (carga, récords y mapa muscular cuentan lo que hizo) y el
// original queda en fit_reemplazos para que el profe lo vea y para poder volver atrás.
// No se puede cambiar un ejercicio que ya tiene series marcadas ni una sesión terminada.

type Sql = ReturnType<typeof getDb>

async function ejercicioDeSesion(sql: Sql, clienteId: number, sesionEjercicioId: number) {
  const [f] = await sql`SELECT e.ejercicio_id, s.id AS sesion_id, s.estado,
      EXISTS(SELECT 1 FROM fit_series_real r JOIN fit_series_plan p ON p.id=r.serie_plan_id WHERE p.sesion_ejercicio_id=e.id) AS con_series,
      (SELECT original_ejercicio_id FROM fit_reemplazos WHERE sesion_ejercicio_id=e.id) AS original
    FROM fit_sesion_ejercicios e JOIN fit_sesion_bloques b ON b.id=e.bloque_id JOIN fit_sesiones s ON s.id=b.sesion_id
    WHERE e.id=${sesionEjercicioId} AND s.cliente_id=${clienteId}`
  if (!f) throw new ErrorFit('Ejercicio no encontrado', 404)
  if (f.estado === 'hecha') throw new ErrorFit('La sesión ya está terminada.', 409)
  if (f.con_series) throw new ErrorFit('Ya marcaste series de este ejercicio: no se puede cambiar.', 409)
  return f as { ejercicio_id: number; sesion_id: number; original: number | null }
}

const cambioSchema = z.object({ sesion_ejercicio_id: idSchema, ejercicio_id: idSchema })

export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    if (s.rol !== 'cliente_fit') throw new ErrorFit('Solo el alumno cambia ejercicios desde el entrenamiento.', 403)
    const c = await clienteAutorizado(s, null)
    const d = cambioSchema.parse(await req.json())
    const sql = getDb()
    const f = await ejercicioDeSesion(sql, c.id, d.sesion_ejercicio_id)
    if (d.ejercicio_id === f.ejercicio_id) return NextResponse.json({ ok: true })
    const [ok] = await sql`SELECT 1 FROM fit_ejercicios WHERE id=${d.ejercicio_id} AND (profe_id IS NULL OR profe_id=${c.profe_id})`
    if (!ok) throw new ErrorFit('Ejercicio no disponible', 404)
    const original = f.original ?? f.ejercicio_id
    await sql.transaction(d.ejercicio_id === original ? [
      sql`DELETE FROM fit_reemplazos WHERE sesion_ejercicio_id=${d.sesion_ejercicio_id}`,
      sql`UPDATE fit_sesion_ejercicios SET ejercicio_id=${d.ejercicio_id} WHERE id=${d.sesion_ejercicio_id}`,
      sql`UPDATE fit_sesiones SET version=version+1,updated_at=NOW() WHERE id=${f.sesion_id}`,
    ] : [
      sql`INSERT INTO fit_reemplazos(sesion_ejercicio_id,cliente_id,original_ejercicio_id) VALUES(${d.sesion_ejercicio_id},${c.id},${original})
        ON CONFLICT (sesion_ejercicio_id) DO NOTHING`,
      sql`UPDATE fit_sesion_ejercicios SET ejercicio_id=${d.ejercicio_id} WHERE id=${d.sesion_ejercicio_id}`,
      sql`UPDATE fit_sesiones SET version=version+1,updated_at=NOW() WHERE id=${f.sesion_id}`,
    ])
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}

/** Volver al ejercicio que había puesto el profe. */
export async function DELETE(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    if (s.rol !== 'cliente_fit') throw new ErrorFit('Solo el alumno cambia ejercicios desde el entrenamiento.', 403)
    const c = await clienteAutorizado(s, null)
    const sesionEjercicioId = idSchema.parse(req.nextUrl.searchParams.get('sesion_ejercicio_id'))
    const sql = getDb()
    const f = await ejercicioDeSesion(sql, c.id, sesionEjercicioId)
    if (!f.original) return NextResponse.json({ ok: true })
    await sql.transaction([
      sql`UPDATE fit_sesion_ejercicios SET ejercicio_id=${f.original} WHERE id=${sesionEjercicioId}`,
      sql`DELETE FROM fit_reemplazos WHERE sesion_ejercicio_id=${sesionEjercicioId}`,
      sql`UPDATE fit_sesiones SET version=version+1,updated_at=NOW() WHERE id=${f.sesion_id}`,
    ])
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
