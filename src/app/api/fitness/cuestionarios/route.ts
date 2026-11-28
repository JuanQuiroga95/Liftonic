import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { faltaMigracionFit } from '@/lib/fitness/db'
import { idSchema } from '@/lib/fitness/validacion'
import { cuestionarioSchema, validarRespuestas, resumenRespuestas, type Pregunta } from '@/lib/fitness/cuestionarios'
import { sendPushToUser } from '@/lib/fitness/push'

export const dynamic = 'force-dynamic'
const migracion = () => NextResponse.json({ disponible: false, error: 'Los cuestionarios se activan cuando se ejecuten las migraciones de Fitness.' }, { status: 503 })

// Cuestionarios del profe.
// Profe: GET (lista) · GET ?id (detalle con envíos y resumen) · POST (crear) ·
//        POST {accion:'enviar'} · PUT (editar) · DELETE ?id (archivar).
// Cliente: GET (pendientes) · PATCH {envio_id, respuestas}.
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const sql = getDb()
    if (s.rol === 'cliente_fit') {
      const c = await clienteAutorizado(s, null)
      const pendientes = await sql`
        SELECT e.id AS envio_id, e.enviado_at, q.titulo, q.descripcion, q.preguntas
        FROM fit_cuestionario_envios e JOIN fit_cuestionarios q ON q.id = e.cuestionario_id
        WHERE e.cliente_id = ${c.id} AND e.respondido_at IS NULL AND NOT q.archivado
        ORDER BY e.enviado_at`
      return NextResponse.json({ disponible: true, pendientes })
    }
    const id = req.nextUrl.searchParams.get('id')
    if (!id) {
      const lista = await sql`
        SELECT q.id, q.titulo, q.descripcion, q.preguntas, q.updated_at,
               COUNT(e.id)::int AS enviados, COUNT(e.respondido_at)::int AS respondidos, MAX(e.enviado_at) AS ultimo_envio
        FROM fit_cuestionarios q LEFT JOIN fit_cuestionario_envios e ON e.cuestionario_id = q.id
        WHERE q.profe_id = ${s.userId} AND NOT q.archivado
        GROUP BY q.id ORDER BY q.updated_at DESC`
      return NextResponse.json({ disponible: true, cuestionarios: lista })
    }
    const [q] = await sql`SELECT id, titulo, descripcion, preguntas FROM fit_cuestionarios WHERE id = ${idSchema.parse(id)} AND profe_id = ${s.userId}`
    if (!q) throw new ErrorFit('Cuestionario no encontrado', 404)
    const envios = await sql`
      SELECT e.id, e.cliente_id, u.nombre AS cliente, e.enviado_at, e.respondido_at, e.respuestas
      FROM fit_cuestionario_envios e JOIN fit_clientes c ON c.id = e.cliente_id JOIN usuarios u ON u.id = c.usuario_id
      WHERE e.cuestionario_id = ${q.id} ORDER BY e.enviado_at DESC`
    const respondidos = (envios as any[]).filter(e => e.respondido_at).map(e => ({ ...e, respondido_at: new Date(e.respondido_at).toISOString() }))
    return NextResponse.json({ disponible: true, cuestionario: q, envios, resumen: resumenRespuestas(q.preguntas as Pregunta[], respondidos) })
  } catch (e) {
    if (faltaMigracionFit(e)) return migracion()
    return errorFit(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const body = await req.json()
    const sql = getDb()
    if (body?.accion === 'enviar') {
      const d = z.object({ id: idSchema, cliente_ids: z.array(idSchema).min(1).max(200) }).parse(body)
      const [q] = await sql`SELECT id, titulo FROM fit_cuestionarios WHERE id = ${d.id} AND profe_id = ${s.userId} AND NOT archivado`
      if (!q) throw new ErrorFit('Cuestionario no encontrado', 404)
      const ids = Array.from(new Set(d.cliente_ids))
      for (const id of ids) await clienteAutorizado(s, id)
      // Al que ya tiene este mismo cuestionario sin responder no se le manda otro: se le recuerda.
      const nuevos = await sql`
        INSERT INTO fit_cuestionario_envios (cuestionario_id, cliente_id)
        SELECT ${q.id}, x FROM unnest(${ids}::int[]) AS x
        WHERE NOT EXISTS (SELECT 1 FROM fit_cuestionario_envios e WHERE e.cuestionario_id = ${q.id} AND e.cliente_id = x AND e.respondido_at IS NULL)
        RETURNING cliente_id`
      const usuarios = await sql`SELECT usuario_id FROM fit_clientes WHERE id = ANY(${ids}::int[]) AND activo`
      await Promise.all((usuarios as any[]).map(u => sendPushToUser(sql, u.usuario_id, {
        title: '📝 Tu profe te mandó un cuestionario', body: `${q.titulo} · son un par de minutos`, url: '/dashboard/alumno/fitness', tag: `fit-cuestionario-${q.id}`,
      }).catch(() => null)))
      return NextResponse.json({ ok: true, enviados: (nuevos as any[]).length, recordados: ids.length - (nuevos as any[]).length })
    }
    const d = cuestionarioSchema.parse(body)
    const [r] = await sql`
      INSERT INTO fit_cuestionarios (profe_id, gym_id, titulo, descripcion, preguntas)
      SELECT usuario_id, gym_id, ${d.titulo}, ${d.descripcion}, ${JSON.stringify(d.preguntas)}::jsonb FROM fit_profes WHERE usuario_id = ${s.userId}
      RETURNING id`
    return NextResponse.json({ ok: true, id: r.id }, { status: 201 })
  } catch (e) {
    if (faltaMigracionFit(e)) return migracion()
    return errorFit(e)
  }
}

// Editar no toca las respuestas ya dadas: quedan con las preguntas que tenían ids iguales.
export async function PUT(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const body = await req.json()
    const id = idSchema.parse(body?.id)
    const d = cuestionarioSchema.parse(body)
    const rows = await getDb()`UPDATE fit_cuestionarios SET titulo = ${d.titulo}, descripcion = ${d.descripcion}, preguntas = ${JSON.stringify(d.preguntas)}::jsonb, updated_at = NOW()
      WHERE id = ${id} AND profe_id = ${s.userId} RETURNING id`
    if (!rows.length) throw new ErrorFit('Cuestionario no encontrado', 404)
    return NextResponse.json({ ok: true })
  } catch (e) {
    if (faltaMigracionFit(e)) return migracion()
    return errorFit(e)
  }
}

// Archivar en vez de borrar: las respuestas siguen siendo historia del cliente.
export async function DELETE(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const id = idSchema.parse(req.nextUrl.searchParams.get('id'))
    const rows = await getDb()`UPDATE fit_cuestionarios SET archivado = true, updated_at = NOW() WHERE id = ${id} AND profe_id = ${s.userId} RETURNING id`
    if (!rows.length) throw new ErrorFit('Cuestionario no encontrado', 404)
    return NextResponse.json({ ok: true })
  } catch (e) {
    if (faltaMigracionFit(e)) return migracion()
    return errorFit(e)
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    if (s.rol !== 'cliente_fit') throw new ErrorFit('Solo el cliente responde sus cuestionarios.', 403)
    const c = await clienteAutorizado(s, null)
    const body = await req.json()
    const envioId = idSchema.parse(body?.envio_id)
    const sql = getDb()
    const [e] = await sql`
      SELECT e.id, q.preguntas, q.titulo, q.profe_id FROM fit_cuestionario_envios e JOIN fit_cuestionarios q ON q.id = e.cuestionario_id
      WHERE e.id = ${envioId} AND e.cliente_id = ${c.id} AND e.respondido_at IS NULL`
    if (!e) throw new ErrorFit('Este cuestionario ya fue respondido o no existe.', 404)
    let respuestas
    try { respuestas = validarRespuestas(e.preguntas as Pregunta[], body?.respuestas || {}) } catch (err) { throw new ErrorFit(err instanceof Error ? err.message : 'Revisá las respuestas.') }
    await sql`UPDATE fit_cuestionario_envios SET respuestas = ${JSON.stringify(respuestas)}::jsonb, respondido_at = NOW() WHERE id = ${e.id}`
    const [u] = await sql`SELECT u.nombre FROM fit_clientes c JOIN usuarios u ON u.id = c.usuario_id WHERE c.id = ${c.id}`
    await sendPushToUser(sql, e.profe_id, { title: `📝 ${u?.nombre || 'Un cliente'} respondió «${e.titulo}»`, body: 'Mirá las respuestas en Cuestionarios.', url: '/dashboard/profesor/fitness', tag: `fit-respuesta-${e.id}` }).catch(() => null)
    return NextResponse.json({ ok: true })
  } catch (e) {
    if (faltaMigracionFit(e)) return migracion()
    return errorFit(e)
  }
}
