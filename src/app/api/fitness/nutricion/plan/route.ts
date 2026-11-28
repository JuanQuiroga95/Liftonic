import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, exigirFuncion, datosCliente, tieneFuncion } from '@/lib/fitness/http'
import { leerPlanes, diasConEntreno } from '@/lib/fitness/planNutriDb'
import { planNutriSchema, planVigente, paraCliente, esMenor, objetivoDelDia } from '@/lib/fitness/nutricion'
import { fechaSchema } from '@/lib/fitness/validacion'
import { leerPerfilNutri } from '@/lib/fitness/perfilNutriDb'

export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const q = req.nextUrl.searchParams
    const c = await clienteAutorizado(s, q.get('cliente_id'))
    const hoy = fechaSchema.parse(q.get('hoy'))
    await exigirFuncion(c.profe_id, 'nutricion')
    const [planes, d, porDia, entrenos] = await Promise.all([leerPlanes(c.id), datosCliente(c.id), tieneFuncion(c.profe_id, 'objetivos_dia'), diasConEntreno(c.id, hoy, hoy)])
    if (!porDia) for (const p of planes) p.obj_entreno = null
    const menor = esMenor(d.fecha_nac, hoy)
    const vigente = planVigente(planes, hoy)
    // El objetivo del día depende de si ese día hay sesión (cuando el plan distingue entreno y descanso).
    let objetivo_dia: any = vigente ? objetivoDelDia(vigente, entrenos.has(hoy)) : null
    // Sin kcal del profe, el objetivo sale del test de nutrición del cliente (si lo hizo).
    if (!objetivo_dia?.kcal_obj && !menor) {
      const m = (await leerPerfilNutri(c.id))?.meta
      if (m) objetivo_dia = { kcal_obj: m.kcal, prot_g: m.prot_g, carb_g: m.carb_g, grasa_g: m.grasa_g, kcal_min: m.kcal_min, kcal_max: m.kcal_max, tipo: 'test' }
    }
    if (s.rol === 'cliente_fit') return NextResponse.json({ plan: vigente && paraCliente(vigente, menor), objetivo_dia: objetivo_dia && paraCliente(objetivo_dia, menor), menor })
    return NextResponse.json({ plan: vigente, objetivo_dia, historial: planes, menor })
  } catch (e) { return errorFit(e) }
}
// Un plan nuevo cierra el anterior el día previo, así el historial queda sin superposiciones.
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const body = await req.json()
    const c = await clienteAutorizado(s, body?.cliente_id)
    await exigirFuncion(s.userId, 'nutricion')
    const p = planNutriSchema.parse(body)
    const objEntreno = p.obj_entreno?.kcal_obj && await tieneFuncion(s.userId, 'objetivos_dia') ? JSON.stringify(p.obj_entreno) : null
    const sql = getDb()
    // Sin objetivos de entreno no se nombra la columna: guardar planes sigue andando antes de migrar.
    const insertar = objEntreno
      ? sql`INSERT INTO fit_nutri_planes(cliente_id,profe_id,gym_id,desde,hasta,kcal_obj,prot_g,carb_g,grasa_g,obj_entreno,guia,comidas)
          SELECT ${c.id},${s.userId},gym_id,${p.desde}::date,${p.hasta}::date,${p.kcal_obj},${p.prot_g},${p.carb_g},${p.grasa_g},${objEntreno}::jsonb,${p.guia},${JSON.stringify(p.comidas)}::jsonb
          FROM fit_clientes WHERE id=${c.id} RETURNING id`
      : sql`INSERT INTO fit_nutri_planes(cliente_id,profe_id,gym_id,desde,hasta,kcal_obj,prot_g,carb_g,grasa_g,guia,comidas)
          SELECT ${c.id},${s.userId},gym_id,${p.desde}::date,${p.hasta}::date,${p.kcal_obj},${p.prot_g},${p.carb_g},${p.grasa_g},${p.guia},${JSON.stringify(p.comidas)}::jsonb
          FROM fit_clientes WHERE id=${c.id} RETURNING id`
    const [, rows] = await sql.transaction([
      sql`UPDATE fit_nutri_planes SET hasta=(${p.desde}::date - 1) WHERE cliente_id=${c.id} AND desde<${p.desde}::date AND (hasta IS NULL OR hasta>=${p.desde}::date)`,
      insertar,
    ])
    return NextResponse.json({ ok: true, id: rows[0].id }, { status: 201 })
  } catch (e) { return errorFit(e) }
}
