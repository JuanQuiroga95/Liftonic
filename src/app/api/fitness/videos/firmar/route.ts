import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { sesionFit, errorFit, ErrorFit } from '@/lib/fitness/http'
import { rateLimit } from '@/lib/fitness/security'
import { firmarSubidaR2 } from '@/lib/fitness/r2'
import { TIPOS_ARCHIVO_EJERCICIO, archivoEjercicioValido, ERROR_ARCHIVO_EJERCICIO } from '@/lib/fitness/archivoEjercicio'

export const dynamic = 'force-dynamic'
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const rl = rateLimit(req, { limit: 20, windowMs: 60_000, key: `fit-video:${s.userId}` })
    if (!rl.allowed) return rl.response!
    const { contentType, size } = await req.json()
    if (!archivoEjercicioValido(contentType, size)) throw new ErrorFit(ERROR_ARCHIVO_EJERCICIO)
    const extension = TIPOS_ARCHIVO_EJERCICIO[contentType]
    // Mismo bucket que Liftonic, prefijo propio: nunca pisamos sus objetos existentes.
    const firma = await firmarSubidaR2(`wellness_fit/${s.userId}/${randomUUID()}.${extension}`, contentType, size)
    if (!firma) throw new ErrorFit('Falta configurar el storage de videos.', 503)
    return NextResponse.json(firma)
  } catch (e) { return errorFit(e) }
}
