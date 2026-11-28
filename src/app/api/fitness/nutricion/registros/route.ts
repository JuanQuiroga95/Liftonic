import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit, exigirFuncion, datosCliente } from '@/lib/fitness/http'
import { z } from 'zod'
import { registroNutriSchema, itemSchema, paraCliente, esMenor, totales, macrosDe, sugerenciasFrecuentes, type ItemNutri } from '@/lib/fitness/nutricion'
import { fechaSchema, idSchema } from '@/lib/fitness/validacion'

export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const q = req.nextUrl.searchParams
    const c = await clienteAutorizado(s, q.get('cliente_id'))
    await exigirFuncion(c.profe_id, 'contador')
    const desde = fechaSchema.parse(q.get('desde')), hasta = fechaSchema.parse(q.get('hasta'))
    const registros = await getDb()`SELECT id,fecha::text AS fecha,momento,origen,foto_url,items,created_at FROM fit_nutri_registros
      WHERE cliente_id=${c.id} AND fecha BETWEEN ${desde}::date AND ${hasta}::date ORDER BY fecha,created_at`
    const menor = esMenor((await datosCliente(c.id)).fecha_nac, hasta)
    // Sugerencias por comida: lo que más registró en cada momento los últimos 60 días, para repetirlo con un toque.
    const frecuentes = q.get('frecuentes') ? sugerenciasFrecuentes(await getDb()`SELECT momento,items FROM fit_nutri_registros
      WHERE cliente_id=${c.id} AND fecha >= (${hasta}::date - 60) ORDER BY fecha DESC,created_at DESC LIMIT 400` as any[]) : undefined
    const respuesta = { registros, totales: totales((registros as any[]).flatMap(r => r.items)), menor, ...(frecuentes && { frecuentes }) }
    return NextResponse.json(s.rol === 'cliente_fit' ? paraCliente(respuesta, menor) : respuesta)
  } catch (e) { return errorFit(e) }
}
// Registrar es opcional y siempre es una estimación: se guarda lo que el cliente confirmó.
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const c = await clienteAutorizado(s, null)
    await exigirFuncion(c.profe_id, 'contador')
    const r = registroNutriSchema.parse(await req.json())
    r.items = await recalcular(r.items)
    const rows = await getDb()`INSERT INTO fit_nutri_registros(cliente_id,profe_id,gym_id,fecha,momento,origen,foto_url,items)
      SELECT id,profe_id,gym_id,${r.fecha}::date,${r.momento},${r.origen},${r.foto_url},${JSON.stringify(r.items)}::jsonb FROM fit_clientes WHERE id=${c.id} RETURNING id`
    return NextResponse.json({ ok: true, id: rows[0].id }, { status: 201 })
  } catch (e) { return errorFit(e) }
}
// Editar una comida ya guardada (quitar un alimento o cambiar gramos). Sin alimentos, se borra.
export async function PATCH(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const c = await clienteAutorizado(s, null)
    const body = await req.json()
    const id = idSchema.parse(body?.id)
    const items = await recalcular(z.array(itemSchema).max(40).parse(body?.items))
    const rows = items.length
      ? await getDb()`UPDATE fit_nutri_registros SET items=${JSON.stringify(items)}::jsonb WHERE id=${id} AND cliente_id=${c.id} RETURNING id`
      : await getDb()`DELETE FROM fit_nutri_registros WHERE id=${id} AND cliente_id=${c.id} RETURNING id`
    if (!rows.length) throw new ErrorFit('Registro no encontrado', 404)
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}
export async function DELETE(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const c = await clienteAutorizado(s, null)
    const id = idSchema.parse(req.nextUrl.searchParams.get('id'))
    const rows = await getDb()`DELETE FROM fit_nutri_registros WHERE id=${id} AND cliente_id=${c.id} RETURNING id`
    if (!rows.length) throw new ErrorFit('Registro no encontrado', 404)
    return NextResponse.json({ ok: true })
  } catch (e) { return errorFit(e) }
}

// Los macros de un alimento de la base se recalculan en el servidor: no se confía en lo que manda el celu,
// y un menor (que nunca recibe números) puede mandar 0 sin que el registro quede vacío.
async function recalcular(items: ItemNutri[]): Promise<ItemNutri[]> {
  const ids = items.map(i => i.alimento_id).filter((x): x is number => !!x)
  if (!ids.length) return items
  const base = new Map(((await getDb()`SELECT id,kcal::float AS kcal,prot::float AS prot,carb::float AS carb,grasa::float AS grasa FROM fit_alimentos WHERE id=ANY(${ids}::int[])`) as any[]).map(a => [a.id, a]))
  return items.map(i => i.alimento_id && base.has(i.alimento_id) ? { ...i, ...macrosDe(base.get(i.alimento_id), i.gramos) } : i)
}
