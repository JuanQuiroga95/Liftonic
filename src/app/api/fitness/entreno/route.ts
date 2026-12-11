import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { registroSchema, sesionAtrasada, sesionParaHoy } from '@/lib/fitness/entreno'
import { lunesDe } from '@/lib/fitness/sesiones'
import { fechaSchema, idSchema } from '@/lib/fitness/validacion'
import { addDays } from '@/lib/localDate'
import { avisarCierre } from '@/lib/fitness/historial'
import { EXTRAS_VACIOS, guardarExtras, leerExtras, leerMejores, leerUltimas } from '@/lib/fitness/registroExtras'

export const dynamic = 'force-dynamic'

// "Hoy" lo decide el celu del cliente (su zona horaria), no el servidor en UTC.
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    if (s.rol !== 'cliente_fit') throw new ErrorFit('Solo el cliente entrena desde acá.', 403)
    const c = await clienteAutorizado(s, null)
    const sql = getDb()
    const q = req.nextUrl.searchParams
    let id: number | null = q.get('id') ? idSchema.parse(q.get('id')) : null
    // Si hoy tiene sesión y además le quedó una sin hacer de esta semana, se la avisamos aparte.
    let atrasada: { id: number; fecha: string; titulo: string } | null = null
    if (!id) {
      const hoy = fechaSchema.parse(q.get('hoy'))
      const lista = await sql`SELECT id,fecha::text,hora::text,estado,inicio_at,titulo FROM fit_sesiones
        WHERE cliente_id=${c.id} AND fecha BETWEEN ${lunesDe(hoy)}::date AND ${addDays(hoy, 14)}::date` as any[]
      id = sesionParaHoy(lista, hoy)?.id ?? null
      const a = sesionAtrasada(lista, hoy)
      if (a && a.id !== id) atrasada = { id: a.id, fecha: a.fecha, titulo: a.titulo }
      if (!id) return NextResponse.json({ sesion: null, ultimas: [], atrasada, mejores: [], extras: EXTRAS_VACIOS })
    }
    const rows = await sql`SELECT *,fecha::text,hora::text FROM fit_sesiones_detalle WHERE id=${id} AND cliente_id=${c.id}`
    if (!rows.length) throw new ErrorFit('Sesión no encontrada', 404)
    const ids = (rows[0].bloques as any[]).flatMap(b => b.ejercicios.map((e: any) => e.ejercicio_id))
    // Todas las series de la última sesión anterior de cada ejercicio, mejores marcas y extras.
    const [ultimas, mejores, extras] = await Promise.all([
      leerUltimas(sql, c.id, id, rows[0].fecha, ids),
      leerMejores(sql, c.id, id, ids),
      leerExtras(sql, c.id, id, ids),
    ])
    return NextResponse.json({ sesion: rows[0], ultimas, atrasada, mejores, extras })
  } catch (e) { return errorFit(e) }
}

export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    if (s.rol !== 'cliente_fit') throw new ErrorFit('Solo el cliente registra su entrenamiento.', 403)
    const c = await clienteAutorizado(s, null)
    const d = registroSchema.parse(await req.json())
    const sql = getDb()
    const rows = await sql`SELECT fit_registrar_entreno(${c.id},${d.sesion_id},${d.inicio_at}::timestamptz,${JSON.stringify(d.series)}::jsonb,
      ${JSON.stringify(d.rpe_ejercicios)}::jsonb,${JSON.stringify(d.fin)}::jsonb) AS estado`
    // Lados, sub-series, notas y ajuste: aparte, y nunca rompen el guardado de lo anterior.
    if (rows[0].estado !== 'cerrada') await guardarExtras(sql, c.id, d)
    // La sesión queda en el día en que realmente la hizo (la del lunes hecha el martes, o una
    // adelantada), así el calendario del profe, la nutrición y la carga muestran lo que pasó.
    // Solo días cercanos: un registro offline que llega tarde no la manda a cualquier fecha.
    if (rows[0].estado === 'hecha' && d.fin?.fecha) await sql`UPDATE fit_sesiones SET fecha=${d.fin.fecha}::date,version=version+1,updated_at=NOW()
      WHERE id=${d.sesion_id} AND cliente_id=${c.id} AND estado='hecha' AND fecha<>${d.fin.fecha}::date
        AND ${d.fin.fecha}::date BETWEEN CURRENT_DATE-7 AND CURRENT_DATE+1`
    // Récords y medallas vuelven en la respuesta para festejarlos en pantalla, además de la push.
    if (rows[0].estado === 'hecha') await sql`UPDATE fit_sesiones SET updated_at=now() WHERE id=${d.sesion_id} AND cliente_id=${c.id}`
    const logros = rows[0].estado === 'hecha' ? await avisarCierre(c.id, d.sesion_id) : null
    return NextResponse.json({ ok: true, estado: rows[0].estado, logros })
  } catch (e) { return errorFit(e) }
}
