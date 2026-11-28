import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { after } from 'next/server'
import { z } from 'zod'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, errorFit } from '@/lib/fitness/http'
import { prefsFit } from '@/lib/fitness/historial'
import { AVISO_PREVIO_SEG, llevaAvisoPrevio } from '@/lib/fitness/entreno'
import { sendPushToUser } from '@/lib/fitness/push'

export const dynamic = 'force-dynamic'
// Con la app cerrada el celu frena el contador de la página, así que el aviso lo manda el servidor:
// la función queda esperando el descanso y después envía el push. 300 s es el tope de Vercel.
export const maxDuration = 300
const ESPERA_MAX_SEG = 285

const descansoSchema = z.object({
  seg: z.number().int().min(1).max(3600),
  tipo: z.enum(['serie', 'ejercicio']),
  siguiente: z.string().trim().max(120).optional(),
})
const dormir = (ms: number) => new Promise(r => setTimeout(r, Math.max(0, ms)))

// Si el cliente salteó el descanso, le sumó tiempo o arrancó otro, el token ya no es el mismo y no se avisa.
async function sigueVigente(sql: any, usuarioId: number, token: string) {
  const rows = await sql`SELECT 1 FROM fit_descansos WHERE usuario_id=${usuarioId} AND token=${token}::uuid`
  return rows.length > 0
}

async function esperarYAvisar(usuarioId: number, token: string, finMs: number, seg: number, tipo: 'serie' | 'ejercicio', siguiente?: string) {
  const sql = getDb()
  const url = '/fit'
  try {
    if (llevaAvisoPrevio(seg)) {
      await dormir(finMs - AVISO_PREVIO_SEG * 1000 - Date.now())
      if (!await sigueVigente(sql, usuarioId, token)) return
      await sendPushToUser(sql, usuarioId, { title: '⏱️ Te quedan 10 segundos', body: 'Preparate para la próxima.', url, tag: 'fit-descanso', vibrate: [120, 80, 120] }, { TTL: 15, urgency: 'high' })
    }
    await dormir(finMs - Date.now())
    const borradas = await sql`DELETE FROM fit_descansos WHERE usuario_id=${usuarioId} AND token=${token}::uuid RETURNING 1`
    if (!borradas.length) return
    const body = tipo === 'ejercicio' ? (siguiente ? `Seguí con ${siguiente}.` : 'Seguí con el próximo ejercicio.') : 'Vamos con la próxima serie.'
    await sendPushToUser(sql, usuarioId, { title: '💪 ¡Terminó el descanso!', body, url, tag: 'fit-descanso', renotify: true, requireInteraction: true, vibrate: [300, 120, 300, 120, 300] }, { TTL: 60, urgency: 'high' })
  } catch (e) { console.error('[fit/descanso]', e) }
}

export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const d = descansoSchema.parse(await req.json())
    const sql = getDb()
    const token = randomUUID(), finMs = Date.now() + d.seg * 1000
    await sql`INSERT INTO fit_descansos(usuario_id,token,fin_at) VALUES(${s.userId},${token}::uuid,${new Date(finMs).toISOString()})
      ON CONFLICT(usuario_id) DO UPDATE SET token=EXCLUDED.token,fin_at=EXCLUDED.fin_at,updated_at=NOW()`
    // Descansos de más de ~5 minutos quedan solo con el contador de la pantalla.
    const avisa = d.seg <= ESPERA_MAX_SEG && (await prefsFit(sql, s.userId)).push
    if (avisa) after(() => esperarYAvisar(s.userId, token, finMs, d.seg, d.tipo, d.siguiente))
    return NextResponse.json({ ok: true, avisa })
  } catch (e) { return errorFit(e) }
}

export async function DELETE(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    await getDb()`DELETE FROM fit_descansos WHERE usuario_id=${s.userId}`
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
