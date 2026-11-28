import { getDb } from '@/lib/fitness/sql'
import { sendPushToUser, wasAlreadySent, markAsSent } from '@/lib/fitness/push'
import { getTodayInTZ } from '@/lib/timezones'
import { records, medallas, textoRecord, type SesionHist, type SerieHist } from './logros'
import { avisoProfe, variante, PREFS_FIT_DEFECTO, type PrefsFit } from './avisos'

type Sql = ReturnType<typeof getDb>

/** Todo lo entrenado por un cliente: alcanza para logros, récords y carga (un cliente, no un plantel). */
export async function historialCliente(sql: Sql, clienteId: number): Promise<{ sesiones: SesionHist[]; series: SerieHist[]; rpes: any[] }> {
  const [sesiones, series, rpes] = await Promise.all([
    sql`SELECT id,fecha::text AS fecha,estado,titulo,rpe_sesion::float AS rpe_sesion,duracion_real_min::float AS duracion_real_min
      FROM fit_sesiones WHERE cliente_id=${clienteId} ORDER BY fecha,id`,
    sql`SELECT s.id AS sesion_id,s.fecha::text AS fecha,e.ejercicio_id,x.nombre AS ejercicio,x.grupo_muscular_principal AS grupo,
        x.grupos_secundarios AS secundarios,p.tipo,r.kg::float AS kg,r.reps,r.rir::float AS rir
      FROM fit_series_real r JOIN fit_series_plan p ON p.id=r.serie_plan_id JOIN fit_sesion_ejercicios e ON e.id=p.sesion_ejercicio_id
      JOIN fit_sesion_bloques b ON b.id=e.bloque_id JOIN fit_sesiones s ON s.id=b.sesion_id JOIN fit_ejercicios x ON x.id=e.ejercicio_id
      WHERE s.cliente_id=${clienteId} ORDER BY s.fecha,s.id,p.n`,
    sql`SELECT s.id AS sesion_id,s.fecha::text AS fecha,e.ejercicio_id,x.nombre AS ejercicio,r.rpe::float AS rpe
      FROM fit_ejercicio_rpe r JOIN fit_sesion_ejercicios e ON e.id=r.sesion_ejercicio_id JOIN fit_sesion_bloques b ON b.id=e.bloque_id
      JOIN fit_sesiones s ON s.id=b.sesion_id JOIN fit_ejercicios x ON x.id=e.ejercicio_id WHERE s.cliente_id=${clienteId}`,
  ])
  return { sesiones: sesiones as SesionHist[], series: series as SerieHist[], rpes: rpes as any[] }
}

export async function prefsFit(sql: Sql, usuarioId: number): Promise<PrefsFit & { timezone: string }> {
  const rows = await sql`SELECT * FROM fit_notif_prefs WHERE usuario_id=${usuarioId}`.catch(() => [])
  return { ...PREFS_FIT_DEFECTO, timezone: 'America/Argentina/Buenos_Aires', ...(rows[0] || {}) }
}

/**
 * Al cerrar una sesión: récords de esa sesión y medallas nuevas al cliente, y el aviso al profe.
 * Nunca rompe el guardado del entrenamiento: si algo falla, se loguea y listo.
 */
export async function avisarCierre(clienteId: number, sesionId: number): Promise<{ records: string[]; medallas: string[] }> {
  const sql = getDb()
  try {
    const [c] = await sql`SELECT c.usuario_id,c.profe_id,c.gym_id,u.nombre FROM fit_clientes c JOIN usuarios u ON u.id=c.usuario_id WHERE c.id=${clienteId}`
    const [s] = await sql`SELECT titulo,rpe_sesion::float AS rpe,comentario_cliente FROM fit_sesiones WHERE id=${sesionId}`
    const h = await historialCliente(sql, clienteId)
    const hoy = h.sesiones.find(x => x.id === sesionId)?.fecha || new Date().toISOString().slice(0, 10)
    const nuevosRecords = records(h.series).filter(r => r.sesion_id === sesionId).map(textoRecord)
    const ganadas = medallas(h.sesiones, h.series, hoy)
    const nuevas: string[] = []
    for (const m of ganadas) {
      const ins = await sql`INSERT INTO fit_logros(cliente_id,codigo,obtenido_at,gym_id) VALUES(${clienteId},${m.codigo},${m.fecha}::date,${c.gym_id})
        ON CONFLICT DO NOTHING RETURNING codigo`.catch(() => [])
      if (ins.length) nuevas.push(m.titulo)
    }
    const prefs = await prefsFit(sql, c.usuario_id)
    if (prefs.push && prefs.logros && (nuevosRecords.length || nuevas.length)) {
      await sendPushToUser(sql, c.usuario_id, {
        title: nuevosRecords.length ? '🏆 ¡Nuevo récord!' : '🥇 ¡Nueva medalla!',
        body: [...nuevosRecords, ...nuevas.map(n => `Medalla: ${n}`)].slice(0, 3).join(' · '), url: '/dashboard/alumno/fitness', tag: `fit-logro-${sesionId}`,
      })
    }
    const profe = await prefsFit(sql, c.profe_id)
    if (profe.push) await sendPushToUser(sql, c.profe_id, { ...avisoProfe({ cliente: c.nombre, titulo: s.titulo, rpe: s.rpe, comentario: s.comentario_cliente }), tag: `fit-cierre-${sesionId}` })
    return { records: nuevosRecords, medallas: nuevas }
  } catch (e) {
    console.error('[fit] avisos de cierre', e)
    return { records: [], medallas: [] }
  }
}

/** "Tu profe te armó la semana": una por cliente y por día, aunque el profe cargue veinte sesiones. */
export async function avisarCambios(clienteIds: number[]) {
  const sql = getDb()
  try {
    const clientes = await sql`SELECT id,usuario_id FROM fit_clientes WHERE id=ANY(${clienteIds}::int[]) AND activo`
    await Promise.all((clientes as any[]).map(async c => {
      const prefs = await prefsFit(sql, c.usuario_id)
      if (!prefs.push || !prefs.cambios) return
      const hoy = getTodayInTZ(prefs.timezone)
      if (await wasAlreadySent(sql, c.usuario_id, 'fit_cambios', hoy)) return
      await markAsSent(sql, c.usuario_id, 'fit_cambios', hoy)
      await sendPushToUser(sql, c.usuario_id, { title: 'Plan actualizado', body: variante('cambios', hoy), url: '/dashboard/alumno/fitness', tag: 'fit-cambios' })
    }))
  } catch (e) { console.error('[fit] aviso de cambios', e) }
}
