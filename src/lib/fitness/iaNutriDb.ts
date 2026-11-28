import { getDb } from '@/lib/fitness/sql'
import { alimentoDetectado, normalizar, type Detectado } from './fotoPlato'
import { macrosDe, type Alimento } from './nutricion'

/**
 * Lo que detectó la IA (en una foto o en un texto) → propuesta para que el cliente revise.
 * La base tiene prioridad; si no hay coincidencia confiable, queda la estimación de la IA marcada como tal.
 */
export async function proponerItems(profeId: number, detectados: Detectado[]) {
  const palabras = Array.from(new Set(detectados.flatMap(x => normalizar(x.nombre).split(' ').filter(t => t.length > 2)))).map(t => `%${t.slice(0, 5)}%`)
  const candidatos = await getDb()`SELECT id,nombre,marca,fuente,kcal::float AS kcal,prot::float AS prot,carb::float AS carb,grasa::float AS grasa,porciones FROM fit_alimentos
    WHERE (profe_id IS NULL OR profe_id=${profeId}) AND (fuente='base' OR lower(nombre) LIKE ANY(${palabras}::text[])) ORDER BY (fuente='base') DESC,id LIMIT 1000`
  return detectados.map(x => {
    const propuesta = alimentoDetectado(x, candidatos as Alimento[])
    return { detectado: x.nombre, gramos: x.gramos, ...propuesta, ...(propuesta.alimento ? macrosDe(propuesta.alimento, x.gramos) : {}) }
  })
}
