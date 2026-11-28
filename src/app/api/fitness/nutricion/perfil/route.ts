import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit, exigirFuncion } from '@/lib/fitness/http'
import { faltaMigracionFit } from '@/lib/fitness/db'
import { esMenor } from '@/lib/fitness/nutricion'
import { testNutriSchema, calcularMeta } from '@/lib/fitness/metaNutri'
import { leerPerfilNutri } from '@/lib/fitness/perfilNutriDb'
import { fechaSchema, edadEn } from '@/lib/fitness/validacion'

export const dynamic = 'force-dynamic'
// El test de nutrición: lo completa el cliente al entrar a Nutrición y lo ve su profe.
// Con menores no hay test: no se les calculan calorías.
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const q = req.nextUrl.searchParams
    const c = await clienteAutorizado(s, q.get('cliente_id'))
    await exigirFuncion(c.profe_id, 'nutricion')
    const hoy = fechaSchema.parse(q.get('hoy'))
    const sql = getDb()
    const [cli] = await sql`SELECT fecha_nac::text AS fecha_nac, sexo FROM fit_clientes WHERE id=${c.id}` as any[]
    if (esMenor(cli.fecha_nac, hoy)) return NextResponse.json({ menor: true, perfil: null, sugeridos: {} })
    // Lo que ya se sabe del cliente precarga el test: edad, sexo y la última evaluación corporal.
    const [ev] = await sql`SELECT peso_kg::float AS peso, grasa_pct::float AS grasa_pct FROM fit_evaluaciones
      WHERE cliente_id=${c.id} AND peso_kg IS NOT NULL ORDER BY fecha DESC, id DESC LIMIT 1`.catch(e => { if (faltaMigracionFit(e)) return []; throw e }) as any[]
    const sexo = /^f/i.test(cli.sexo || '') ? 'femenino' : /^m/i.test(cli.sexo || '') ? 'masculino' : null
    const sugeridos = { edad: edadEn(cli.fecha_nac, hoy), sexo, peso: ev?.peso ?? null, grasa_pct: ev?.grasa_pct ?? null }
    return NextResponse.json({ menor: false, perfil: await leerPerfilNutri(c.id), sugeridos })
  } catch (e) { return errorFit(e) }
}

export async function PUT(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const body = await req.json()
    const c = await clienteAutorizado(s, s.rol === 'cliente_fit' ? null : body?.cliente_id)
    await exigirFuncion(c.profe_id, 'nutricion')
    const hoy = fechaSchema.parse(body?.hoy)
    const [cli] = await getDb()`SELECT fecha_nac::text AS fecha_nac FROM fit_clientes WHERE id=${c.id}` as any[]
    if (esMenor(cli.fecha_nac, hoy)) throw new ErrorFit('El test de calorías es para mayores de 18 años.', 403)
    const respuestas = testNutriSchema.parse(body?.respuestas)
    // La meta se calcula acá, no se confía en la que mande el celu.
    const meta = calcularMeta(respuestas, hoy)
    await getDb()`INSERT INTO fit_nutri_perfil(cliente_id,respuestas,meta,updated_at) VALUES(${c.id},${JSON.stringify(respuestas)}::jsonb,${JSON.stringify(meta)}::jsonb,NOW())
      ON CONFLICT(cliente_id) DO UPDATE SET respuestas=EXCLUDED.respuestas, meta=EXCLUDED.meta, updated_at=NOW()`
    return NextResponse.json({ ok: true, perfil: { respuestas, meta, updated_at: new Date().toISOString() } })
  } catch (e) { return errorFit(e) }
}
