import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { crearSesionesSchema, fechasElegidas, fechasRepetidas, planSesionSchema } from '@/lib/fitness/sesiones'
import { faltaMigracionFit } from '@/lib/fitness/db'
import { randomUUID } from 'node:crypto'
import { fechaSchema, idSchema } from '@/lib/fitness/validacion'
import { z } from 'zod'
import { avisarCambios } from '@/lib/fitness/historial'
import { leerExtras, leerUltimas } from '@/lib/fitness/registroExtras'

export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const sql = getDb()
    const q = req.nextUrl.searchParams
    if (q.get('id')) {
      const id = idSchema.parse(q.get('id'))
      const rows = await sql`SELECT *,fecha::text,hora::text FROM fit_sesiones_detalle WHERE id=${id}`
      if (!rows.length) throw new ErrorFit('Sesión no encontrada', 404)
      await clienteAutorizado(s, rows[0].cliente_id)
      // Cuántas sesiones de la misma rutina vienen después y todavía se pueden editar.
      const [r] = await sql`SELECT COUNT(*)::int AS n FROM fit_sesion_rutina a JOIN fit_sesion_rutina b ON b.rutina_id=a.rutina_id AND b.sesion_id<>a.sesion_id
        JOIN fit_sesiones x ON x.id=b.sesion_id WHERE a.sesion_id=${id} AND x.fecha>${rows[0].fecha}::date AND x.estado='planificada' AND x.inicio_at IS NULL`
        .catch(e => { if (faltaMigracionFit(e)) return [{ n: 0 }]; throw e })
      // Lo que registró el alumno además de kg × reps: cambios de ejercicio, notas del día y ajuste.
      // Solo en sesiones empezadas: en una planificada no hay nada que mostrar.
      const ids = (rows[0].bloques as any[]).flatMap(b => b.ejercicios.map((e: any) => e.ejercicio_id))
      const [extras, ultimas] = await Promise.all([
        rows[0].inicio_at || rows[0].estado === 'hecha' ? leerExtras(sql, rows[0].cliente_id, id, ids) : Promise.resolve(null),
        leerUltimas(sql, rows[0].cliente_id, id, rows[0].fecha, ids),
      ])
      return NextResponse.json({ sesion: { ...rows[0], rutina_siguientes: r.n, extras, ultimas } })
    }
    const c = q.get('cliente_id') || s.rol === 'cliente_fit' ? await clienteAutorizado(s, q.get('cliente_id')) : null
    const desde = fechaSchema.parse(q.get('desde')), hasta = fechaSchema.parse(q.get('hasta'))
    const sesiones = await sql`SELECT s.id,s.cliente_id,s.fecha::text,s.hora::text,s.titulo,s.estado,s.version,s.duracion_plan_min,(SELECT color FROM fit_sesion_colores WHERE sesion_id=s.id) AS color,
      s.duracion_real_min,s.rpe_sesion,u.nombre AS cliente_nombre FROM fit_sesiones s
      JOIN fit_clientes c ON c.id=s.cliente_id JOIN usuarios u ON u.id=c.usuario_id
      WHERE s.profe_id=${c?.profe_id || s.userId} AND (${c?.id || null}::int IS NULL OR s.cliente_id=${c?.id || null})
        AND s.fecha BETWEEN ${desde}::date AND ${hasta}::date ORDER BY s.fecha,s.hora,s.id`
    return NextResponse.json({ sesiones })
  } catch (e) { return errorFit(e) }
}
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const d = crearSesionesSchema.parse(await req.json())
    const clientes = Array.from(new Set(d.cliente_ids))
    for (const id of clientes) await clienteAutorizado(s, id)
    const fechas = d.fechas?.length ? fechasElegidas(d.fecha, d.fechas) : fechasRepetidas(d.fecha, d.repetir_dias, d.hasta)
    if (clientes.length * fechas.length > 200) throw new ErrorFit('Dividí esta asignación en tandas de hasta 200 sesiones.')
    const sql = getDb()
    const results = await sql.transaction(clientes.flatMap(id => fechas.map(fecha => sql`SELECT fit_guardar_sesion_v2(${s.userId},${id},${fecha}::date,${d.hora}::time,${JSON.stringify(d.plan)}::jsonb) AS id`)))
    const ids: number[] = results.map(r => r[0].id)
    // Varios días de un mismo cliente quedan unidos como rutina. Si la tabla todavía no se migró,
    // las sesiones se crean igual, solo que sueltas.
    if (fechas.length > 1 && !d.sueltas) {
      const vinculos = clientes.map((_, i) => ({ rutina: randomUUID(), ids: ids.slice(i * fechas.length, (i + 1) * fechas.length) }))
      await sql.transaction(vinculos.map(v => sql`INSERT INTO fit_sesion_rutina(sesion_id,rutina_id) SELECT unnest(${v.ids}::int[]),${v.rutina}::uuid`))
        .catch(e => { if (!faltaMigracionFit(e)) throw e })
    }
    await avisarCambios(clientes)
    return NextResponse.json({ ok: true, ids }, { status: 201 })
  } catch (e) { return errorFit(e) }
}
export async function PUT(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const d = z.object({ id: idSchema, version: idSchema, cliente_id: idSchema, fecha: fechaSchema, hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(), plan: planSesionSchema,
      aplicar_rutina: z.boolean().default(false) }).parse(await req.json())
    await clienteAutorizado(s, d.cliente_id)
    const sql = getDb()
    // Las siguientes de la rutina reciben el mismo plan pero conservan su día y su hora. Las que el
    // cliente ya empezó o hizo no se tocan: su registro es de lo que efectivamente entrenó.
    const siguientes = d.aplicar_rutina ? await sql`SELECT x.id,x.fecha::text AS fecha,x.hora::text AS hora,x.version FROM fit_sesion_rutina a
      JOIN fit_sesion_rutina b ON b.rutina_id=a.rutina_id AND b.sesion_id<>a.sesion_id JOIN fit_sesiones x ON x.id=b.sesion_id
      WHERE a.sesion_id=${d.id} AND x.cliente_id=${d.cliente_id} AND x.profe_id=${s.userId} AND x.estado='planificada' AND x.inicio_at IS NULL
        AND x.fecha>(SELECT fecha FROM fit_sesiones WHERE id=${d.id})`.catch(e => { if (faltaMigracionFit(e)) return []; throw e }) : []
    const plan = JSON.stringify(d.plan)
    await sql.transaction([
      sql`SELECT fit_guardar_sesion_v2(${s.userId},${d.cliente_id},${d.fecha}::date,${d.hora}::time,${plan}::jsonb,${d.id},${d.version})`,
      ...(siguientes as any[]).map(x => sql`SELECT fit_guardar_sesion_v2(${s.userId},${d.cliente_id},${x.fecha}::date,${x.hora}::time,${plan}::jsonb,${x.id},${x.version})`),
    ])
    await avisarCambios([d.cliente_id])
    return NextResponse.json({ ok: true, actualizadas: 1 + siguientes.length })
  } catch (e) { return errorFit(e) }
}
export async function PATCH(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const d = z.object({ id: idSchema, version: idSchema, fecha: fechaSchema.optional(), estado: z.enum(['planificada','salteada']).optional() }).parse(await req.json())
    const sql = getDb()
    const rows = await sql`SELECT cliente_id FROM fit_sesiones WHERE id=${d.id} AND profe_id=${s.userId}`
    if (!rows.length) throw new ErrorFit('Sesión no encontrada', 404)
    await clienteAutorizado(s, rows[0].cliente_id)
    const actualizadas = await sql`UPDATE fit_sesiones SET fecha=COALESCE(${d.fecha || null}::date,fecha),estado=COALESCE(${d.estado || null},estado),version=version+1,updated_at=NOW()
      WHERE id=${d.id} AND profe_id=${s.userId} AND version=${d.version} AND estado<>'hecha' AND inicio_at IS NULL RETURNING id`
    if (!actualizadas.length) throw new ErrorFit('La sesión cambió o ya empezó. Recargá antes de editar.', 409)
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
// Borrar una sesión, o esa y las siguientes de su rutina. Las hechas nunca se borran: son lo que el
// cliente entrenó y alimentan su progreso. Las siguientes de la rutina, además, solo si el cliente
// todavía no las empezó (mismo criterio que al editar en bloque).
export async function DELETE(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const d = z.object({ id: idSchema, rutina: z.boolean().default(false) }).parse(await req.json())
    const sql = getDb()
    const rows = await sql`SELECT cliente_id,estado FROM fit_sesiones WHERE id=${d.id} AND profe_id=${s.userId}`
    if (!rows.length) throw new ErrorFit('Sesión no encontrada', 404)
    await clienteAutorizado(s, rows[0].cliente_id)
    const siguientes = d.rutina ? await sql`SELECT x.id FROM fit_sesion_rutina a
      JOIN fit_sesion_rutina b ON b.rutina_id=a.rutina_id AND b.sesion_id<>a.sesion_id JOIN fit_sesiones x ON x.id=b.sesion_id
      WHERE a.sesion_id=${d.id} AND x.profe_id=${s.userId} AND x.estado<>'hecha' AND x.inicio_at IS NULL
        AND x.fecha>(SELECT fecha FROM fit_sesiones WHERE id=${d.id})`.catch(e => { if (faltaMigracionFit(e)) return []; throw e }) : []
    const ids = [d.id, ...(siguientes as any[]).map(x => Number(x.id))]
    // La elegida se borra aunque esté hecha (el profe la quiere sacar, p. ej. para dejar un cliente
    // en cero); con ella se van las series registradas. Las siguientes de la rutina, solo si no se hicieron.
    const borradas = await sql`DELETE FROM fit_sesiones WHERE profe_id=${s.userId}
      AND (id=${d.id} OR (id=ANY(${ids}::int[]) AND estado<>'hecha')) RETURNING id`
    await avisarCambios([rows[0].cliente_id])
    return NextResponse.json({ ok: true, borradas: borradas.length })
  } catch (e) { return errorFit(e) }
}
