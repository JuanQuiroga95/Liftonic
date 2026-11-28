import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { faltaMigracionFit } from '@/lib/fitness/db'
import { idSchema, fechaSchema, nombreNormalizado } from '@/lib/fitness/validacion'
import { programaSchema, expandirFases, PROGRAMAS_BASE, planDesdeBase, semanasTotales, type Fase } from '@/lib/fitness/programas'
import { lunesDe } from '@/lib/fitness/sesiones'
import { avisarCambios } from '@/lib/fitness/historial'
import { todayLocal } from '@/lib/localDate'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
const migracion = () => NextResponse.json({ disponible: false, error: 'Los programas por fases se activan cuando se ejecuten las migraciones de Fitness.' }, { status: 503 })
const TOPE_SESIONES = 200

// Programas por fases.
// GET: los del profe + los listos por objetivo · GET ?cliente_id: sus asignaciones.
// POST: crear · {accion:'copiar_base', clave} · {accion:'asignar', id, cliente_id, inicio}.
// PUT: editar · DELETE ?id · PATCH: asignación (criterios, avanzar de fase, cancelar).
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const sql = getDb()
    const clienteId = req.nextUrl.searchParams.get('cliente_id')
    if (clienteId) {
      const c = await clienteAutorizado(s, clienteId)
      const asignaciones = await sql`SELECT id, programa_id, nombre, tipo, inicio::text AS inicio, fases, fase_actual, criterios, estado, cardinality(sesion_ids) AS sesiones, created_at
        FROM fit_programa_asignaciones WHERE cliente_id = ${c.id} ORDER BY created_at DESC`
      return NextResponse.json({ disponible: true, asignaciones })
    }
    const programas = await sql`SELECT id, nombre, objetivo, tipo, fases, updated_at FROM fit_programas WHERE profe_id = ${s.userId} ORDER BY updated_at DESC`
    const base = PROGRAMAS_BASE.map(b => ({ clave: b.clave, nombre: b.nombre, objetivo: b.objetivo, tipo: b.tipo, nivel: b.nivel, icono: b.icono,
      fases: b.fases.map(f => ({ nombre: f.nombre, semanas: f.semanas, color: f.color, dias: f.dias.length, sesiones: Array.from(new Set(f.dias.map(d => d.sesion.titulo))) })) }))
    return NextResponse.json({ disponible: true, programas, base })
  } catch (e) { return faltaMigracionFit(e) ? migracion() : errorFit(e) }
}

/** Los ejercicios de un programa listo: los que ya están en la biblioteca (base o del profe) se reusan; los demás se crean del profe. */
async function resolverEjercicios(sql: any, profeId: number, ejercicios: { nombre: string; grupo: string; patron: string }[]): Promise<Map<string, number>> {
  const unicos = Array.from(new Map(ejercicios.map(e => [nombreNormalizado(e.nombre), e])).values())
  const normas = unicos.map(e => nombreNormalizado(e.nombre))
  const existentes = await sql`SELECT id, nombre_normalizado, profe_id FROM fit_ejercicios
    WHERE nombre_normalizado = ANY(${normas}::text[]) AND (profe_id IS NULL OR profe_id = ${profeId}) ORDER BY (profe_id IS NULL)`
  const ids = new Map<string, number>()
  for (const r of existentes as any[]) if (!ids.has(r.nombre_normalizado)) ids.set(r.nombre_normalizado, Number(r.id))
  for (const e of unicos) {
    const n = nombreNormalizado(e.nombre)
    if (ids.has(n)) continue
    const [r] = await sql`INSERT INTO fit_ejercicios(nombre,nombre_normalizado,grupo_muscular_principal,grupos_secundarios,patron,equipamiento,unilateral,descripcion,video_url,video_tipo,origen,profe_id,gym_id,mapeo_revisado)
      SELECT ${e.nombre.trim().replace(/\s+/g, ' ')},${n},${e.grupo},'{}',${e.patron},'',false,'','','LINK','profe',usuario_id,gym_id,true FROM fit_profes WHERE usuario_id=${profeId}
      ON CONFLICT DO NOTHING RETURNING id`
    if (r) ids.set(n, Number(r.id))
    else { const [x] = await sql`SELECT id FROM fit_ejercicios WHERE profe_id=${profeId} AND nombre_normalizado=${n}`; if (x) ids.set(n, Number(x.id)) }
  }
  return ids
}

/** Crea las sesiones en el calendario del cliente (en una transacción) y las une como rutina. */
async function crearSesiones(sql: any, profeId: number, clienteId: number, sesiones: { fecha: string; plan: any }[]): Promise<number[]> {
  if (!sesiones.length) return []
  if (sesiones.length > TOPE_SESIONES) throw new ErrorFit(`El programa genera ${sesiones.length} sesiones: el tope por asignación es ${TOPE_SESIONES}. Acortá las fases.`)
  const res = await sql.transaction(sesiones.map(x => sql`SELECT fit_guardar_sesion_v2(${profeId},${clienteId},${x.fecha}::date,${null}::time,${JSON.stringify(x.plan)}::jsonb) AS id`))
  const ids: number[] = res.map((r: any) => r[0].id)
  await sql`INSERT INTO fit_sesion_rutina(sesion_id,rutina_id) SELECT unnest(${ids}::int[]),${randomUUID()}::uuid`.catch((e: any) => { if (!faltaMigracionFit(e)) throw e })
  return ids
}

export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const body = await req.json()
    const sql = getDb()
    if (body?.accion === 'copiar_base') {
      const b = PROGRAMAS_BASE.find(x => x.clave === body.clave)
      if (!b) throw new ErrorFit('Ese programa no existe.', 404)
      const ids = await resolverEjercicios(sql, s.userId, b.fases.flatMap(f => f.dias.flatMap(d => d.sesion.ejercicios)))
      const idDe = (nombre: string) => { const id = ids.get(nombreNormalizado(nombre)); if (!id) throw new ErrorFit(`No se pudo preparar el ejercicio «${nombre}».`); return id }
      const p = programaSchema.parse({ nombre: b.nombre, objetivo: b.objetivo, tipo: b.tipo,
        fases: b.fases.map(f => ({ ...f, dias: f.dias.map(d => ({ dia: d.dia, plan: planDesdeBase(d.sesion, idDe) })) })) })
      const [r] = await sql`INSERT INTO fit_programas(profe_id,gym_id,nombre,objetivo,tipo,fases)
        SELECT usuario_id,gym_id,${p.nombre},${p.objetivo},${p.tipo},${JSON.stringify(p.fases)}::jsonb FROM fit_profes WHERE usuario_id=${s.userId} RETURNING id`
      return NextResponse.json({ ok: true, id: r.id }, { status: 201 })
    }
    if (body?.accion === 'asignar') {
      const d = z.object({ id: idSchema, cliente_id: idSchema, inicio: fechaSchema }).parse(body)
      const c = await clienteAutorizado(s, d.cliente_id)
      const [p] = await sql`SELECT id, nombre, tipo, fases FROM fit_programas WHERE id=${d.id} AND profe_id=${s.userId}`
      if (!p) throw new ErrorFit('Programa no encontrado', 404)
      const fases = programaSchema.shape.fases.parse(p.fases) as Fase[]
      const inicio = lunesDe(d.inicio)
      // Readaptación: solo la primera fase; las siguientes salen al cumplir los criterios.
      const sesiones = expandirFases(fases, inicio, 0, p.tipo === 'readaptacion' ? 0 : fases.length - 1).filter(x => x.fecha >= d.inicio)
      const ids = await crearSesiones(sql, s.userId, c.id, sesiones)
      const [a] = await sql`INSERT INTO fit_programa_asignaciones(programa_id,cliente_id,profe_id,nombre,tipo,inicio,dias_semana,fases,sesion_ids)
        VALUES(${p.id},${c.id},${s.userId},${p.nombre},${p.tipo},${inicio}::date,${Array.from(new Set(fases.flatMap(f => f.dias.map(x => x.dia))))}::smallint[],${JSON.stringify(fases)}::jsonb,${ids}::int[]) RETURNING id`
      await avisarCambios([c.id])
      return NextResponse.json({ ok: true, id: a.id, sesiones: ids.length, semanas: p.tipo === 'readaptacion' ? fases[0].semanas : semanasTotales(fases) })
    }
    const p = programaSchema.parse(body)
    const [r] = await sql`INSERT INTO fit_programas(profe_id,gym_id,nombre,objetivo,tipo,fases)
      SELECT usuario_id,gym_id,${p.nombre},${p.objetivo},${p.tipo},${JSON.stringify(p.fases)}::jsonb FROM fit_profes WHERE usuario_id=${s.userId} RETURNING id`
    return NextResponse.json({ ok: true, id: r.id }, { status: 201 })
  } catch (e) { return faltaMigracionFit(e) ? migracion() : errorFit(e) }
}

export async function PUT(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const body = await req.json()
    const id = idSchema.parse(body?.id)
    const p = programaSchema.parse(body)
    const rows = await getDb()`UPDATE fit_programas SET nombre=${p.nombre}, objetivo=${p.objetivo}, tipo=${p.tipo}, fases=${JSON.stringify(p.fases)}::jsonb, updated_at=NOW()
      WHERE id=${id} AND profe_id=${s.userId} RETURNING id`
    if (!rows.length) throw new ErrorFit('Programa no encontrado', 404)
    return NextResponse.json({ ok: true })
  } catch (e) { return faltaMigracionFit(e) ? migracion() : errorFit(e) }
}

// Borrar el programa no toca lo ya asignado: cada asignación tiene su copia.
export async function DELETE(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const id = idSchema.parse(req.nextUrl.searchParams.get('id'))
    const rows = await getDb()`DELETE FROM fit_programas WHERE id=${id} AND profe_id=${s.userId} RETURNING id`
    if (!rows.length) throw new ErrorFit('Programa no encontrado', 404)
    return NextResponse.json({ ok: true })
  } catch (e) { return faltaMigracionFit(e) ? migracion() : errorFit(e) }
}

// La asignación: tildar criterios de la fase actual, pasar a la siguiente fase
// (crea sus sesiones desde la semana de la fecha pedida, hoy por defecto) o cancelar
// (borra las sesiones futuras que el cliente todavía no empezó).
export async function PATCH(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const d = z.object({ id: idSchema, criterios: z.record(z.string(), z.array(z.boolean()).max(10)).optional(), avanzar: z.boolean().optional(),
      desde: fechaSchema.optional(), cancelar: z.boolean().optional() }).parse(await req.json())
    const sql = getDb()
    const [a] = await sql`SELECT * FROM fit_programa_asignaciones WHERE id=${d.id} AND profe_id=${s.userId}`
    if (!a) throw new ErrorFit('Asignación no encontrada', 404)
    await clienteAutorizado(s, a.cliente_id)
    if (d.cancelar) {
      await sql`DELETE FROM fit_sesiones WHERE id = ANY(${a.sesion_ids}::int[]) AND estado='planificada' AND inicio_at IS NULL AND fecha >= ${todayLocal()}::date`
      await sql`UPDATE fit_programa_asignaciones SET estado='cancelada', updated_at=NOW() WHERE id=${a.id}`
      await avisarCambios([a.cliente_id])
      return NextResponse.json({ ok: true })
    }
    const criterios = { ...(a.criterios || {}), ...(d.criterios || {}) }
    if (d.avanzar) {
      const fases = a.fases as Fase[]
      const siguiente = a.fase_actual + 1
      if (siguiente >= fases.length) {
        await sql`UPDATE fit_programa_asignaciones SET criterios=${JSON.stringify(criterios)}::jsonb, estado='completada', updated_at=NOW() WHERE id=${a.id}`
        return NextResponse.json({ ok: true, completada: true })
      }
      const desde = d.desde || todayLocal()
      const sesiones = expandirFases(fases, lunesDe(desde), siguiente, siguiente).filter(x => x.fecha >= desde)
      const ids = await crearSesiones(sql, s.userId, a.cliente_id, sesiones)
      await sql`UPDATE fit_programa_asignaciones SET criterios=${JSON.stringify(criterios)}::jsonb, fase_actual=${siguiente},
        sesion_ids = sesion_ids || ${ids}::int[], updated_at=NOW() WHERE id=${a.id}`
      await avisarCambios([a.cliente_id])
      return NextResponse.json({ ok: true, fase: siguiente, sesiones: ids.length })
    }
    await sql`UPDATE fit_programa_asignaciones SET criterios=${JSON.stringify(criterios)}::jsonb, updated_at=NOW() WHERE id=${a.id}`
    return NextResponse.json({ ok: true })
  } catch (e) { return faltaMigracionFit(e) ? migracion() : errorFit(e) }
}
