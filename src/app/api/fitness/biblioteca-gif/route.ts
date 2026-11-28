import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, errorFit, ErrorFit } from '@/lib/fitness/http'
import { ATRIBUCION, GIFDB_FUENTE, IMPORTAR_GIF_SQL, filaImportarGif, type EjercicioGif } from '@/lib/fitness/gifdb'
import catalogo from '@/lib/fitness/gifdb-ejercicios.json'

// Biblioteca de fotos; se conserva la ruta histórica por compatibilidad.
//
// GET              el catálogo entero de free-exercise-db. No
//                  cambia entre deploys, así que el navegador lo guarda un día.
// GET ?importados  los ejercicios del catálogo que este profe ya sumó: un mapa
//                  ref → id de su biblioteca. Va aparte y sin caché.
// POST { ref }     suma el ejercicio a la biblioteca del profe.
//
// Lo importado se marca en `media` ({ fuente: 'free-exercise-db', ref }) y no en una
// columna nueva: así no depende de una migración.

export const dynamic = 'force-dynamic'
const ejercicios = (catalogo as { ejercicios: EjercicioGif[] }).ejercicios
const porRef = new Map(ejercicios.map(e => [e.ref, e]))

async function importados(profeId: number): Promise<Record<string, number>> {
  const sql = getDb()
  const filas = await sql`SELECT e.id, m->>'ref' AS ref FROM fit_ejercicios e, jsonb_array_elements(e.media) m
    WHERE e.profe_id = ${profeId} AND m->>'fuente' = ${GIFDB_FUENTE}`
  return Object.fromEntries((filas as any[]).map(f => [String(f.ref), Number(f.id)]))
}

export async function GET(req: NextRequest) {
  try {
    if (req.nextUrl.searchParams.has('importados')) {
      const s = await sesionFit(req, true)
      return NextResponse.json({ importados: await importados(s.userId) }, { headers: { 'Cache-Control': 'no-store' } })
    }
    // El catálogo no toca la base: son datos abiertos, y que quien pide sea un
    // profe ya lo comprueba el middleware con el token (permisoFitness). Pasar
    // por sesionFit eran dos consultas a Neon solo para devolver un JSON fijo.
    return NextResponse.json({ ejercicios: ejercicios.map(e => ({ ...e, pasos: e.resumen ? [e.resumen] : [] })), atribucion: ATRIBUCION }, { headers: { 'Cache-Control': 'private, max-age=86400' } })
  } catch (e) { return errorFit(e) }
}

export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const ref = String((await req.json().catch(() => ({})))?.ref || '')
    // Solo viaja el id: nombre, fotos y textos salen del catálogo del servidor,
    // así nadie puede colar otra URL como si fuera de la biblioteca.
    const e = porRef.get(ref)
    if (!e) throw new ErrorFit('Ese ejercicio no está en la biblioteca de imágenes.', 404)

    try {
      // Una sola ida a la base: devuelve el que ya tenía o lo inserta (ver IMPORTAR_GIF_SQL).
      const [fila] = await getDb()(IMPORTAR_GIF_SQL, [s.userId, ref, JSON.stringify(filaImportarGif(e))]) as any[]
      if (!fila) throw new ErrorFit('No se encontró tu cuenta de profe.', 403)
      return NextResponse.json({ ok: true, id: Number(fila.id), ...(fila.ya ? { ya: true } : {}) }, { status: fila.ya ? 200 : 201 })
    } catch (err: any) {
      if (err?.code !== '23505') throw err
      // Dos clics seguidos: el segundo choca con el primero, que ya lo guardó.
      const otra = (await importados(s.userId))[ref]
      if (otra) return NextResponse.json({ ok: true, id: otra, ya: true })
      throw new ErrorFit(`Ya tenés un ejercicio llamado «${e.nombre}» en tu biblioteca.`, 409)
    }
  } catch (e) { return errorFit(e) }
}
