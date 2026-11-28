import { NextRequest, NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { getSessionFromRequest, type Session } from '@/lib/fitness/auth'
import { getDb } from '@/lib/fitness/sql'
import { permisoFitness, esFitness } from './rutas'
import { cuentaFitActiva, buscarClienteFit, faltaMigracionFit } from './db'
import { exigirClienteDelProfe, AccesoFitError } from './acceso'
import { idSchema } from './validacion'
import { planIncluye, type FuncionFit } from './planes'

export class ErrorFit extends Error {
  status: number
  constructor(message: string, status = 400) { super(message); this.status = status }
}
export async function sesionFit(req: NextRequest, soloProfe = false): Promise<Session> {
  const s = await getSessionFromRequest(req)
  if (!s || !esFitness(s) || (soloProfe && s.rol !== 'profe_fit') || !await cuentaFitActiva(s)) throw new AccesoFitError()
  if (permisoFitness(s, req.nextUrl.pathname, req.method) !== true) throw new AccesoFitError()
  return s
}
export async function clienteAutorizado(s: Session, id: unknown) {
  let clienteId = id
  if (!clienteId && s.rol === 'cliente_fit') {
    const sql = getDb()
    const rows = await sql`SELECT id FROM fit_clientes WHERE usuario_id = ${s.userId} AND activo`
    clienteId = rows[0]?.id
  }
  return exigirClienteDelProfe(s, idSchema.parse(clienteId), buscarClienteFit)
}
export function errorFit(error: unknown) {
  if (error instanceof ZodError) return NextResponse.json({ error: error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('. ') }, { status: 400 })
  if (error instanceof SyntaxError) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
  if (error instanceof AccesoFitError || error instanceof ErrorFit) return NextResponse.json({ error: error.message }, { status: error.status })
  if ((error as any)?.code === '42501') return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
  if ((error as any)?.code === '40001') return NextResponse.json({ error: 'La sesión cambió o ya empezó. Recargá antes de editar.' }, { status: 409 })
  if ((error as any)?.code === 'P0001' && (error as any)?.message === 'La sesión ya tiene resultados registrados. No se pueden reemplazar sus ejercicios.') return NextResponse.json({ error: (error as any).message }, { status: 409 })
  if (faltaMigracionFit(error)) return NextResponse.json({ error: 'Esta función requiere ejecutar las migraciones de Fitness.' }, { status: 503 })
  if ((error as any)?.code === '23505') return NextResponse.json({ error: 'Ese registro ya existe. Revisá el usuario o nombre.' }, { status: 409 })
  console.error('[fit]', error)
  return NextResponse.json({ error: 'No se pudo completar. Intentá de nuevo.' }, { status: 500 })
}

/** Nutrición y demás funciones pagas se miran contra el plan del profe dueño del cliente. */
export async function planDelProfe(profeId: number): Promise<string | null> {
  const rows = await getDb()`SELECT plan FROM fit_profes WHERE usuario_id=${profeId}`
  return rows[0]?.plan ?? null
}
/** ¿Master encendió la división en planes? Sin la tabla (migración pendiente) queda apagada: todos tienen todo. */
export async function planesDivididos(): Promise<boolean> {
  const rows = await getDb()`SELECT valor FROM fit_config WHERE clave='planes_divididos'`.catch(e => { if (faltaMigracionFit(e)) return []; throw e })
  return rows[0]?.valor === true
}
export async function exigirFuncion(profeId: number, funcion: FuncionFit) {
  if (!await tieneFuncion(profeId, funcion)) throw new ErrorFit('Esta función es del plan Premium.', 403)
}
export async function tieneFuncion(profeId: number, funcion: FuncionFit) {
  if (!await planesDivididos()) return true
  return planIncluye(await planDelProfe(profeId), funcion)
}
/** Datos del cliente que definen qué puede ver (menores: sin números de nutrición). */
export async function datosCliente(clienteId: number) {
  const rows = await getDb()`SELECT fecha_nac::text AS fecha_nac,profe_id,gym_id FROM fit_clientes WHERE id=${clienteId}`
  return rows[0] as { fecha_nac: string | null; profe_id: number; gym_id: number | null }
}
