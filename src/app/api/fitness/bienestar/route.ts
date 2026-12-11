import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit } from '@/lib/fitness/http'
import { faltaMigracionFit } from '@/lib/fitness/db'
import { fechaSchema } from '@/lib/fitness/validacion'
import { checkinSchema, puntajeReadiness, semaforo, sugerencia, zonaValida, alertasDolor, nombreZona, type RegistroDolor } from '@/lib/fitness/bienestar'
import { sendPushToUser, wasAlreadySent, markAsSent } from '@/lib/fitness/push'
import { addDays } from '@/lib/localDate'

export const dynamic = 'force-dynamic'
const sinTablas = (e: unknown) => faltaMigracionFit(e)
const COLS_CHECKIN = `fecha::text AS fecha, sueno, energia, estres, animo, puntaje, nota`
const COLS_DOLOR = `fecha::text AS fecha, vista, zona, lado, intensidad, tipo`

// Readiness y bodychart.
// - Cliente: ?fecha → su check-in de ese día y los últimos 30 días.
// - Profe: ?resumen=1 → el último check-in de cada cliente (semáforo de la lista);
//          ?cliente_id → 90 días de check-ins, 120 de dolores y las alertas.
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const q = req.nextUrl.searchParams
    const sql = getDb()
    if (s.rol === 'profe_fit' && q.get('resumen')) {
      const hoy = fechaSchema.parse(q.get('hoy'))
      const [checkins, dolores] = await Promise.all([
        sql`SELECT DISTINCT ON (k.cliente_id) k.cliente_id, k.fecha::text AS fecha, k.puntaje
            FROM fit_checkins k JOIN fit_clientes c ON c.id = k.cliente_id
            WHERE c.profe_id = ${s.userId} AND k.fecha >= ${addDays(hoy, -2)}::date
            ORDER BY k.cliente_id, k.fecha DESC`,
        sql`SELECT d.cliente_id, d.fecha::text AS fecha, d.vista, d.zona, d.lado, d.intensidad, d.tipo
            FROM fit_dolores d JOIN fit_clientes c ON c.id = d.cliente_id
            WHERE c.profe_id = ${s.userId} AND d.fecha >= ${addDays(hoy, -13)}::date`,
      ])
      const porCliente = new Map<number, RegistroDolor[]>()
      for (const d of dolores as any[]) porCliente.set(d.cliente_id, [...(porCliente.get(d.cliente_id) || []), d])
      const alertas = Object.fromEntries(Array.from(porCliente.entries()).map(([id, rs]) => [id, alertasDolor(rs, hoy)]).filter(([, a]) => (a as any[]).length))
      return NextResponse.json({ disponible: true, checkins, alertas })
    }
    const c = await clienteAutorizado(s, q.get('cliente_id'))
    const hasta = fechaSchema.parse(q.get('fecha') || q.get('hoy'))
    const dias = s.rol === 'profe_fit' ? 90 : 30
    const [checkins, dolores] = await Promise.all([
      sql(`SELECT ${COLS_CHECKIN}${s.rol === 'cliente_fit' ? ", to_jsonb(fit_checkins)->>'ciclo' AS ciclo, to_jsonb(fit_checkins) ? 'ciclo' AS admite_ciclo" : ''} FROM fit_checkins WHERE cliente_id=$1 AND fecha BETWEEN $2::date AND $3::date ORDER BY fecha`, [c.id, addDays(hasta, -dias + 1), hasta]),
      sql(`SELECT ${COLS_DOLOR} FROM fit_dolores WHERE cliente_id=$1 AND fecha BETWEEN $2::date AND $3::date ORDER BY fecha`, [c.id, addDays(hasta, -119), hasta]),
    ]) as any[][]
    const delDia = checkins.find(k => k.fecha === hasta) || null
    return NextResponse.json({
      disponible: true,
      admite_ciclo: s.rol === 'cliente_fit' && (delDia?.admite_ciclo ?? (await sql`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='fit_checkins' AND column_name='ciclo') AS ok`)[0].ok),
      checkin: delDia && { ...delDia, dolores: dolores.filter(d => d.fecha === hasta) },
      checkins, dolores, alertas: alertasDolor(dolores, hasta),
    })
  } catch (e) {
    if (sinTablas(e)) return NextResponse.json({ disponible: false, checkin: null, checkins: [], dolores: [], alertas: [] })
    return errorFit(e)
  }
}

// El check-in del día. Rehacerlo reemplaza el anterior (y sus zonas).
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    if (s.rol !== 'cliente_fit') throw new ErrorFit('Solo el cliente hace su check-in.', 403)
    const c = await clienteAutorizado(s, null)
    const d = checkinSchema.parse(await req.json())
    if (d.dolores.some(x => !zonaValida(x))) throw new ErrorFit('Una de las zonas marcadas no existe.')
    const puntaje = puntajeReadiness(d)
    const sql = getDb()
    await sql.transaction([
      sql`INSERT INTO fit_checkins(cliente_id,fecha,sueno,energia,estres,animo,puntaje,nota,profe_id,gym_id)
          SELECT id,${d.fecha}::date,${d.sueno},${d.energia},${d.estres},${d.animo},${puntaje},${d.nota},profe_id,gym_id FROM fit_clientes WHERE id=${c.id}
          ON CONFLICT (cliente_id,fecha) DO UPDATE SET sueno=EXCLUDED.sueno,energia=EXCLUDED.energia,estres=EXCLUDED.estres,
            animo=EXCLUDED.animo,puntaje=EXCLUDED.puntaje,nota=EXCLUDED.nota,created_at=NOW()`,
      ...(d.ciclo !== undefined ? [sql`UPDATE fit_checkins SET ciclo=${d.ciclo} WHERE cliente_id=${c.id} AND fecha=${d.fecha}::date`] : []),
      sql`DELETE FROM fit_dolores WHERE cliente_id=${c.id} AND fecha=${d.fecha}::date`,
      ...d.dolores.map(x => sql`INSERT INTO fit_dolores(cliente_id,fecha,vista,zona,lado,intensidad,tipo)
          VALUES(${c.id},${d.fecha}::date,${x.vista},${x.zona},${x.lado},${x.intensidad},${x.tipo})`),
    ])
    const sem = semaforo(puntaje)
    // Al profe solo le llega lo que pide que lo mire: semáforo rojo o una molestia
    // fuerte/repetida. Una vez por cliente y día, aunque rehaga el check-in.
    try {
      const dolores = await sql(`SELECT ${COLS_DOLOR} FROM fit_dolores WHERE cliente_id=$1 AND fecha >= $2::date`, [c.id, addDays(d.fecha, -13)]) as any[]
      const alertas = alertasDolor(dolores, d.fecha)
      if (sem === 'rojo' || alertas.length) {
        const [info] = await sql`SELECT c.profe_id, u.nombre FROM fit_clientes c JOIN usuarios u ON u.id=c.usuario_id WHERE c.id=${c.id}`
        if (info && !(await wasAlreadySent(sql, info.profe_id, `fit_bienestar_${c.id}`, d.fecha))) {
          await markAsSent(sql, info.profe_id, `fit_bienestar_${c.id}`, d.fecha)
          await sendPushToUser(sql, info.profe_id, {
            title: sem === 'rojo' ? `🔴 ${info.nombre} llega con readiness ${puntaje}` : `⚠️ ${info.nombre}: ${alertas[0].label}`,
            body: [sem === 'rojo' ? 'Conviene bajar la intensidad de hoy.' : '', alertas.length ? `${alertas[0].label} · ${alertas[0].motivo}` : ''].filter(Boolean).join(' '),
            url: '/dashboard/profesor', tag: `fit-bienestar-${c.id}`,
          })
        }
      }
    } catch (e) { console.error('[fit/bienestar] aviso al profe', e) }
    return NextResponse.json({ ok: true, puntaje, semaforo: sem, sugerencia: sugerencia(puntaje, d.dolores.map(x => ({ zona: x.zona, intensidad: x.intensidad }))),
      zonas: d.dolores.map(x => nombreZona(x.zona, x.vista, x.lado)) })
  } catch (e) {
    if (sinTablas(e)) return NextResponse.json({ error: 'El check-in se activa cuando se ejecuten las migraciones de Fitness.' }, { status: 503 })
    return errorFit(e)
  }
}
