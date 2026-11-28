import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, exigirFuncion, tieneFuncion } from '@/lib/fitness/http'
import { leerPlanes, diasConEntreno } from '@/lib/fitness/planNutriDb'
import { historialCliente } from '@/lib/fitness/historial'
import { semanaCruzada, planVigente, objetivoDelDia, scoreNutricional } from '@/lib/fitness/nutricion'
import { srpe, type SesionCarga } from '@/lib/fitness/carga'
import { lunesDe } from '@/lib/fitness/sesiones'
import { fechaSchema } from '@/lib/fitness/validacion'
import { leerPerfilNutri, leerPasos } from '@/lib/fitness/perfilNutriDb'
import { conPasos } from '@/lib/fitness/metaNutri'
import { addDays } from '@/lib/localDate'

export const dynamic = 'force-dynamic'
// Vista del profe: lo que registró el cliente contra su objetivo, día por día, al lado de la carga.
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const q = req.nextUrl.searchParams
    const c = await clienteAutorizado(s, q.get('cliente_id'))
    await exigirFuncion(s.userId, 'contador')
    const lunes = lunesDe(fechaSchema.parse(q.get('semana')))
    const sql = getDb()
    const [registros, planes, h, entrenos, porDia, conScore, perfil, pasos] = await Promise.all([
      sql`SELECT fecha::text AS fecha,items FROM fit_nutri_registros WHERE cliente_id=${c.id} AND fecha BETWEEN ${lunes}::date AND ${addDays(lunes, 6)}::date`,
      leerPlanes(c.id), historialCliente(sql, c.id), diasConEntreno(c.id, lunes, addDays(lunes, 6)),
      tieneFuncion(s.userId, 'objetivos_dia'), tieneFuncion(s.userId, 'score'), leerPerfilNutri(c.id), leerPasos(c.id, lunes, addDays(lunes, 6)),
    ])
    // Sin kcal en el plan, se compara contra el objetivo del test del cliente (lo mismo que ve él).
    const delTest = perfil && { kcal_obj: perfil.meta.kcal, prot_g: perfil.meta.prot_g, carb_g: perfil.meta.carb_g, grasa_g: perfil.meta.grasa_g, tipo: 'test' as const }
    if (!porDia) for (const p of planes) p.obj_entreno = null
    const tonelajes = new Map<number, number>()
    for (const x of h.series) tonelajes.set(x.sesion_id, (tonelajes.get(x.sesion_id) || 0) + x.kg * x.reps)
    const sesiones = (h.sesiones as SesionCarga[]).filter(x => x.estado === 'hecha').map(x => ({ fecha: x.fecha, ua: srpe(x), tonelaje: tonelajes.get(x.id) || 0, titulo: (x as any).titulo }))
    const dias = semanaCruzada(lunes, registros as any[], sesiones).map(d => {
      const plan = planVigente(planes, d.fecha)
      const delPlan = plan ? objetivoDelDia(plan, entrenos.has(d.fecha)) : null
      // Los pasos cargados de más suben el objetivo del test; sin pasos, vale la actividad habitual.
      const base = delPlan?.kcal_obj ? delPlan : delTest || delPlan
      const objetivo = base && conPasos(base, pasos[d.fecha], perfil?.respuestas)
      return { ...d, pasos: pasos[d.fecha] ?? null, objetivo, score: conScore && objetivo ? scoreNutricional(d, objetivo, d.registros > 0)?.score ?? null : null }
    })
    return NextResponse.json({ lunes, dias })
  } catch (e) { return errorFit(e) }
}
