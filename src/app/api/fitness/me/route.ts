import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/fitness/auth'
import { getDb } from '@/lib/fitness/sql'
import { esFitness } from '@/lib/fitness/rutas'
import { cuentaFitActiva } from '@/lib/fitness/db'
import { funcionesDe, PLANES_FIT, esPlanFit } from '@/lib/fitness/planes'
import { planesDivididos } from '@/lib/fitness/http'

export const dynamic = 'force-dynamic'
// El plan es del profe: el cliente ve lo que incluye el plan de su profe. Las pantallas lo usan
// para mostrar u ofrecer funciones; las APIs igual lo vuelven a validar.
export async function GET(req: NextRequest) {
  const s = await getSessionFromRequest(req)
  if (!s || !esFitness(s) || !await cuentaFitActiva(s)) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
  const sql = getDb()
  const rows: any[] = s.rol === 'profe_fit' ? await sql`SELECT plan FROM fit_profes WHERE usuario_id=${s.userId}`
    : s.rol === 'cliente_fit' ? await sql`SELECT p.plan FROM fit_clientes c JOIN fit_profes p ON p.usuario_id=c.profe_id WHERE c.usuario_id=${s.userId} AND c.activo LIMIT 1`
    : []
  const plan = rows[0]?.plan ?? null, divididos = await planesDivididos()
  return NextResponse.json({ nombre: s.nombre, rol: s.rol, producto: 'fitness', plan, plan_nombre: esPlanFit(plan) ? PLANES_FIT[plan].nombre : null, planes_divididos: divididos, funciones: funcionesDe(plan, divididos) })
}
