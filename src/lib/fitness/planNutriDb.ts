import { getDb } from '@/lib/fitness/sql'
import { faltaMigracionFit } from './db'

const COLS = `id,desde::text AS desde,hasta::text AS hasta,kcal_obj::float AS kcal_obj,prot_g::float AS prot_g,carb_g::float AS carb_g,grasa_g::float AS grasa_g,guia,comidas`
/** Planes del cliente, del más nuevo al más viejo. obj_entreno se agregó después: si el deploy llega antes que la migración, se lee como null. */
export async function leerPlanes(clienteId: number): Promise<any[]> {
  const sql = getDb()
  const q = (obj: string) => sql(`SELECT ${COLS},${obj} AS obj_entreno FROM fit_nutri_planes WHERE cliente_id=$1 ORDER BY desde DESC,id DESC`, [clienteId]).run()
  return q('obj_entreno').catch(e => { if (!faltaMigracionFit(e)) throw e; return q('NULL') })
}
/** Días con sesión (planificada o hecha, no salteada) entre dos fechas: definen qué objetivo corresponde. */
export async function diasConEntreno(clienteId: number, desde: string, hasta: string): Promise<Set<string>> {
  const rows = await getDb()`SELECT DISTINCT fecha::text AS fecha FROM fit_sesiones WHERE cliente_id=${clienteId} AND fecha BETWEEN ${desde}::date AND ${hasta}::date AND estado<>'salteada'`
  return new Set((rows as any[]).map(r => r.fecha))
}
