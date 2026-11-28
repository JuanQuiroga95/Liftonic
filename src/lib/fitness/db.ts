import { getDb } from '@/lib/fitness/sql'
import type { BuscarCliente, SesionFit } from './acceso'

export function faltaMigracionFit(error: unknown): boolean {
  return ['42P01', '42703', '42883'].includes((error as { code?: string })?.code || '')
}

export const buscarClienteFit: BuscarCliente = async id => {
  const sql = getDb()
  const rows = await sql`SELECT id, usuario_id, profe_id, activo FROM fit_clientes WHERE id = ${id}`
    .catch(error => { if (faltaMigracionFit(error)) return []; throw error })
  return rows[0] as Awaited<ReturnType<BuscarCliente>> || null
}

// Se consulta la cuenta actual: darla de baja también corta una cookie todavía vigente.
export async function cuentaFitActiva(s: SesionFit): Promise<boolean> {
  const sql = getDb()
  const rows = await sql`SELECT id FROM usuarios WHERE id = ${s.userId} AND activo = true
    AND producto = 'fitness' AND rol = ${s.rol}`
    .catch(error => { if (faltaMigracionFit(error)) return []; throw error })
  if (!rows.length) return false
  if (s.rol === 'gym_admin') {
    const g = await sql`SELECT 1 FROM fit_gym_admins a JOIN fit_gimnasios g ON g.id = a.gym_id WHERE a.usuario_id = ${s.userId} AND g.activo`
      .catch(error => { if (faltaMigracionFit(error)) return []; throw error })
    return g.length > 0
  }
  if (s.rol === 'profe_fit') {
    const profes = await sql`SELECT usuario_id FROM fit_profes WHERE usuario_id = ${s.userId}`
      .catch(error => { if (faltaMigracionFit(error)) return []; throw error })
    return profes.length > 0
  }
  const clientes = await sql`SELECT c.id FROM fit_clientes c JOIN usuarios p ON p.id = c.profe_id
    WHERE c.usuario_id = ${s.userId} AND c.activo = true AND p.activo = true
      AND p.rol = 'profe_fit' AND p.producto = 'fitness'`
    .catch(error => { if (faltaMigracionFit(error)) return []; throw error })
  return clientes.length > 0
}
