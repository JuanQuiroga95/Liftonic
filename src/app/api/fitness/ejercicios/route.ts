import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, errorFit, ErrorFit } from '@/lib/fitness/http'
import { ejercicioSchema, idSchema, linkVideoValido, nombreNormalizado } from '@/lib/fitness/validacion'
import { actualizarDescripcionGif, type EjercicioGif } from '@/lib/fitness/gifdb'
import catalogo from '@/lib/fitness/gifdb-ejercicios.json'
import { limpiarObjetivo, objetivoAutomatico } from '@/lib/fitness/objetivoEjercicio'
import { faltaMigracionFit } from '@/lib/fitness/db'

const imagenesPorRef = new Map((catalogo.ejercicios as EjercicioGif[]).map(e => [e.ref, e]))

export const dynamic = 'force-dynamic'
function validarVideo(d: { video_url: string; video_tipo: string }, profeId: number) {
  if (!d.video_url) return
  const base = process.env.R2_PUBLIC_URL?.replace(/\/$/, '')
  const valido = d.video_tipo === 'LINK' ? linkVideoValido(d.video_url)
    : base && d.video_url.startsWith(`${base}/wellness_fit/${profeId}/`) && !d.video_url.includes('..') && !d.video_url.includes('?')
  if (!valido) throw new ErrorFit('Usá un link HTTPS de YouTube/Instagram o subí el video desde tu cuenta.')
}
// El objetivo (lo que lee el cliente al lado de la foto) va en su propio UPDATE: si la migración
// todavía no corrió, el ejercicio se guarda igual. Vacío = lo escribe la IA, que arranca en
// paralelo con el guardado para no sumar espera.
function objetivoPara(d: { objetivo: string; nombre: string; grupo_muscular_principal: string; grupos_secundarios: string[]; patron: string; equipamiento: string; unilateral: boolean }) {
  const propio = limpiarObjetivo(d.objetivo)
  return propio ? Promise.resolve(propio) : objetivoAutomatico(d)
}
async function guardarObjetivo(sql: ReturnType<typeof getDb>, id: number, texto: Promise<string>) {
  const t = await texto
  if (!t) return
  await sql`UPDATE fit_ejercicios SET objetivo=${t} WHERE id=${id}`.catch(e => { if (!faltaMigracionFit(e)) throw e })
}
// Columna nueva (asistido): entre el deploy y la migración se guarda el resto igual.
async function guardarAsistido(sql: ReturnType<typeof getDb>, id: number, asistido: boolean) {
  await sql`UPDATE fit_ejercicios SET asistido=${asistido} WHERE id=${id}`.catch(e => { if (!faltaMigracionFit(e)) throw e })
}
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const sql = getDb()
    const ejercicios = await sql`SELECT e.*, (o.ejercicio_id IS NOT NULL) AS oculto FROM fit_ejercicios e
      LEFT JOIN fit_ejercicios_ocultos o ON o.ejercicio_id=e.id AND o.profe_id=${s.userId}
      WHERE e.profe_id IS NULL OR e.profe_id=${s.userId} ORDER BY e.nombre`
    return NextResponse.json({ ejercicios: ejercicios.map(e => actualizarDescripcionGif(e, imagenesPorRef)) })
  } catch (e) { return errorFit(e) }
}
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const d = ejercicioSchema.parse(await req.json())
    validarVideo(d, s.userId)
    const sql = getDb()
    const objetivo = objetivoPara(d)
    const rows = await sql`INSERT INTO fit_ejercicios(nombre,nombre_normalizado,grupo_muscular_principal,grupos_secundarios,
      patron,equipamiento,unilateral,descripcion,video_url,video_tipo,origen,profe_id,gym_id,mapeo_revisado)
      SELECT ${d.nombre},${nombreNormalizado(d.nombre)},${d.grupo_muscular_principal},${d.grupos_secundarios},
        ${d.patron},${d.equipamiento},${d.unilateral},${d.descripcion},${d.video_url},${d.video_tipo},'profe',usuario_id,gym_id,true
      FROM fit_profes WHERE usuario_id=${s.userId} RETURNING id`
    if (rows[0]) { await guardarObjetivo(sql, rows[0].id, objetivo); await guardarAsistido(sql, rows[0].id, d.asistido) }
    return NextResponse.json({ ok: true, id: rows[0].id }, { status: 201 })
  } catch (e) { return errorFit(e) }
}
export async function PATCH(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const body = await req.json()
    const id = idSchema.parse(body.id)
    if (typeof body.oculto !== 'boolean') throw new ErrorFit('Indicá si querés ocultar el ejercicio.')
    const sql = getDb()
    const rows = await sql`SELECT id FROM fit_ejercicios WHERE id=${id} AND (profe_id IS NULL OR profe_id=${s.userId})`
    if (!rows.length) throw new ErrorFit('Ejercicio no encontrado', 404)
    if (body.oculto) await sql`INSERT INTO fit_ejercicios_ocultos(profe_id,ejercicio_id,gym_id)
      SELECT usuario_id,${id},gym_id FROM fit_profes WHERE usuario_id=${s.userId} ON CONFLICT DO NOTHING`
    else await sql`DELETE FROM fit_ejercicios_ocultos WHERE profe_id=${s.userId} AND ejercicio_id=${id}`
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
const yaExiste = (e: unknown) => (e as any)?.code === '23505' ? new ErrorFit('Ya tenés un ejercicio con ese nombre en tu biblioteca.', 409) : e
// Editar. Los propios se actualizan. Los de la biblioteca base (Liftonic, profe_id NULL) son de
// todos los profes: editarlos crea una copia propia con los cambios y oculta el original solo
// para este profe. Las sesiones ya armadas siguen apuntando al original.
export async function PUT(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const body = await req.json()
    const id = idSchema.parse(body.id)
    const d = ejercicioSchema.parse(body)
    const sql = getDb()
    const rows = await sql`SELECT id,profe_id,video_url FROM fit_ejercicios WHERE id=${id} AND (profe_id IS NULL OR profe_id=${s.userId})`
    if (!rows.length) throw new ErrorFit('Ejercicio no encontrado', 404)
    // El video solo se valida si cambió: el de Liftonic vive en otra carpeta y es válido tal cual.
    if (d.video_url !== (rows[0].video_url || '')) validarVideo(d, s.userId)
    const objetivo = objetivoPara(d)
    if (rows[0].profe_id === s.userId) {
      await sql`UPDATE fit_ejercicios SET nombre=${d.nombre},nombre_normalizado=${nombreNormalizado(d.nombre)},grupo_muscular_principal=${d.grupo_muscular_principal},
        grupos_secundarios=${d.grupos_secundarios},patron=${d.patron},equipamiento=${d.equipamiento},unilateral=${d.unilateral},descripcion=${d.descripcion},
        video_url=${d.video_url},video_tipo=${d.video_tipo},mapeo_revisado=true WHERE id=${id} AND profe_id=${s.userId}`.catch(e => { throw yaExiste(e) })
      await guardarObjetivo(sql, id, objetivo)
      await guardarAsistido(sql, id, d.asistido)
      return NextResponse.json({ ok: true, id })
    }
    const [copia] = await sql.transaction([
      sql`INSERT INTO fit_ejercicios(nombre,nombre_normalizado,grupo_muscular_principal,grupos_secundarios,patron,equipamiento,unilateral,descripcion,
          video_url,video_tipo,media,origen,profe_id,gym_id,mapeo_revisado)
        SELECT ${d.nombre},${nombreNormalizado(d.nombre)},${d.grupo_muscular_principal},${d.grupos_secundarios},${d.patron},${d.equipamiento},${d.unilateral},
          ${d.descripcion},${d.video_url},${d.video_tipo},x.media,'profe',p.usuario_id,p.gym_id,true
        FROM fit_ejercicios x, fit_profes p WHERE x.id=${id} AND p.usuario_id=${s.userId} RETURNING id`,
      sql`INSERT INTO fit_ejercicios_ocultos(profe_id,ejercicio_id,gym_id) SELECT usuario_id,${id},gym_id FROM fit_profes WHERE usuario_id=${s.userId} ON CONFLICT DO NOTHING`,
    ]).catch(e => { throw yaExiste(e) })
    await guardarObjetivo(sql, copia[0].id, objetivo)
    await guardarAsistido(sql, copia[0].id, d.asistido)
    return NextResponse.json({ ok: true, id: copia[0].id, copia: true })
  } catch (e) { return errorFit(e) }
}
// Borrar. Uno de la biblioteca base se saca solo de la de este profe (queda en "Mostrar ocultos").
// Uno propio se borra de verdad, salvo que esté en alguna sesión o plantilla: ahí se oculta, porque
// borrarlo rompería esas sesiones.
export async function DELETE(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const id = idSchema.parse((await req.json()).id)
    const sql = getDb()
    const rows = await sql`SELECT profe_id FROM fit_ejercicios WHERE id=${id} AND (profe_id IS NULL OR profe_id=${s.userId})`
    if (!rows.length) throw new ErrorFit('Ejercicio no encontrado', 404)
    const ocultar = () => sql`INSERT INTO fit_ejercicios_ocultos(profe_id,ejercicio_id,gym_id) SELECT usuario_id,${id},gym_id FROM fit_profes WHERE usuario_id=${s.userId} ON CONFLICT DO NOTHING`
    if (rows[0].profe_id !== s.userId) { await ocultar(); return NextResponse.json({ ok: true, oculto: true }) }
    const [uso] = await sql`SELECT EXISTS(SELECT 1 FROM fit_sesion_ejercicios WHERE ejercicio_id=${id})
      OR EXISTS(SELECT 1 FROM fit_plantillas WHERE profe_id=${s.userId} AND jsonb_path_exists(sesiones,'$.** ? (@.ejercicio_id == $id)',jsonb_build_object('id',${id}::int))) AS usado`
    if (uso.usado) { await ocultar(); return NextResponse.json({ ok: true, oculto: true, enUso: true }) }
    await sql.transaction([
      sql`DELETE FROM fit_ejercicios_ocultos WHERE ejercicio_id=${id}`,
      sql`DELETE FROM fit_ejercicios WHERE id=${id} AND profe_id=${s.userId}`,
    ])
    return NextResponse.json({ ok: true, borrado: true })
  } catch (e) { return errorFit(e) }
}
