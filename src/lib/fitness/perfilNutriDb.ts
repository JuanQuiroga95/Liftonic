import { getDb } from '@/lib/fitness/sql'
import { faltaMigracionFit } from './db'
import type { TestNutri, MetaNutri } from './metaNutri'

export type PerfilNutri = { respuestas: TestNutri; meta: MetaNutri; updated_at: string }
/** Test de nutrición del cliente. Si el deploy llega antes que la migración, no hay perfil (el test se ofrece igual). */
export async function leerPerfilNutri(clienteId: number): Promise<PerfilNutri | null> {
  const rows = await getDb()`SELECT respuestas,meta,updated_at FROM fit_nutri_perfil WHERE cliente_id=${clienteId}`
    .catch(e => { if (faltaMigracionFit(e)) return []; throw e })
  return (rows[0] as PerfilNutri) || null
}

/** Pasos cargados entre dos fechas, por fecha. Antes de la migración no hay pasos: se usa la actividad habitual. */
export async function leerPasos(clienteId: number, desde: string, hasta: string): Promise<Record<string, number>> {
  const rows = await getDb()`SELECT fecha::text AS fecha,pasos FROM fit_pasos WHERE cliente_id=${clienteId} AND fecha BETWEEN ${desde}::date AND ${hasta}::date`
    .catch(e => { if (faltaMigracionFit(e)) return []; throw e })
  return Object.fromEntries((rows as any[]).map(r => [r.fecha, r.pasos]))
}
