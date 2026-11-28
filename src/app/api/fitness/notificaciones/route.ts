import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, errorFit } from '@/lib/fitness/http'
import { prefsFit } from '@/lib/fitness/historial'
import { TIMEZONE_OPTIONS } from '@/lib/timezones'

export const dynamic = 'force-dynamic'
// Las horas van de a media hora porque el cron corre cada 30 minutos y compara hora exacta.
const hora = z.string().regex(/^([01]\d|2[0-3]):(00|30)$/)
const prefsSchema = z.object({
  timezone: z.string().refine(tz => TIMEZONE_OPTIONS.some(o => o.tz === tz), 'Zona horaria inválida'),
  push: z.boolean(), recordatorio: z.boolean(), hora_recordatorio: hora, rescate: z.boolean(), hora_rescate: hora,
  logros: z.boolean(), cambios: z.boolean(), resumen: z.boolean(), hora_resumen: hora,
})
export async function GET(req: NextRequest) {
  try { const s = await sesionFit(req); return NextResponse.json({ prefs: await prefsFit(getDb(), s.userId) }) } catch (e) { return errorFit(e) }
}
export async function PUT(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const p = prefsSchema.parse(await req.json())
    const sql = getDb()
    await sql`INSERT INTO fit_notif_prefs(usuario_id,timezone,push,recordatorio,hora_recordatorio,rescate,hora_rescate,logros,cambios,resumen,hora_resumen)
      VALUES(${s.userId},${p.timezone},${p.push},${p.recordatorio},${p.hora_recordatorio},${p.rescate},${p.hora_rescate},${p.logros},${p.cambios},${p.resumen},${p.hora_resumen})
      ON CONFLICT(usuario_id) DO UPDATE SET timezone=EXCLUDED.timezone,push=EXCLUDED.push,recordatorio=EXCLUDED.recordatorio,hora_recordatorio=EXCLUDED.hora_recordatorio,
        rescate=EXCLUDED.rescate,hora_rescate=EXCLUDED.hora_rescate,logros=EXCLUDED.logros,cambios=EXCLUDED.cambios,resumen=EXCLUDED.resumen,hora_resumen=EXCLUDED.hora_resumen,updated_at=NOW()`
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
