import { z } from 'zod'
import { fechaSchema, fotoSchema } from './validacion.ts'
import { lunesDe } from './sesiones.ts'

// Revisión de evaluaciones. "Esta semana" es la de la FECHA de la evaluación (lunes a domingo de hoy).
// Las pendientes de semanas anteriores no se esconden ni se vencen: quedan como atrasadas hasta que
// el profe las marque revisadas. Las futuras (cargadas por adelantado) cuentan como de esta semana
// para no perderlas de vista.
export const revisionSchema = z.object({ id: z.number().int().positive(), revision: z.enum(['pendiente', 'revisada']) })
export type Pendiente = { id: number; cliente_id: number; fecha: string; nombre?: string }
export function clasificarPendientes<T extends Pendiente>(pendientes: T[], hoy: string) {
  const lunes = lunesDe(hoy)
  return { semana: pendientes.filter(p => p.fecha >= lunes), anteriores: pendientes.filter(p => p.fecha < lunes) }
}

export const PERIMETROS = ['cuello', 'pecho', 'brazo', 'cintura', 'cadera', 'muslo', 'gemelo'] as const
const medida = (min: number, max: number) => z.number().min(min).max(max).nullable().default(null)
export const evaluacionSchema = z.object({
  fecha: fechaSchema, peso_kg: medida(20, 400), grasa_pct: medida(2, 70), masa_magra_kg: medida(10, 200),
  perimetros: z.object(Object.fromEntries(PERIMETROS.map(p => [p, medida(10, 250)])) as Record<typeof PERIMETROS[number], ReturnType<typeof medida>>).partial().default({}),
  // Tests libres (1RM real, salto, movilidad…): cada profe mide distinto y no conviene cerrarle la lista.
  tests: z.array(z.object({ nombre: z.string().trim().min(1).max(80), valor: z.number().min(-1000).max(100000), unidad: z.string().max(20).default('') })).max(30).default([]),
  // Fotos de progreso privadas: las ven el profe y el cliente, nadie más. Ya llegan comprimidas del celu.
  fotos: z.array(fotoSchema.refine(Boolean, 'Foto vacía')).max(4).default([]),
  notas: z.string().max(3000).default(''),
})
export type Evaluacion = z.infer<typeof evaluacionSchema> & { id?: number }

const ETIQUETAS: Record<string, [string, string, 1 | -1 | 0]> = {
  // [etiqueta, unidad, sentido que suele buscarse: 1 subir, -1 bajar, 0 neutro]
  peso_kg: ['Peso', 'kg', 0], grasa_pct: ['% graso', '%', -1], masa_magra_kg: ['Masa magra', 'kg', 1],
  ...Object.fromEntries(PERIMETROS.map(p => [`perimetro_${p}`, [`Perímetro ${p}`, 'cm', 0]])),
}
export type Diferencia = { clave: string; etiqueta: string; unidad: string; antes: number | null; despues: number | null; diff: number | null; sentido: 1 | -1 | 0 }

function valores(e: Evaluacion): Record<string, number | null> {
  const v: Record<string, number | null> = { peso_kg: e.peso_kg, grasa_pct: e.grasa_pct, masa_magra_kg: e.masa_magra_kg }
  for (const p of PERIMETROS) v[`perimetro_${p}`] = e.perimetros?.[p] ?? null
  for (const t of e.tests || []) v[`test_${t.nombre.toLowerCase()}`] = t.valor
  return v
}
/** Comparativa entre dos evaluaciones: solo las filas medidas en al menos una de las dos fechas. */
export function comparar(antes: Evaluacion, despues: Evaluacion): Diferencia[] {
  const a = valores(antes), d = valores(despues)
  const unidades = Object.fromEntries([...(antes.tests || []), ...(despues.tests || [])].map(t => [`test_${t.nombre.toLowerCase()}`, [t.nombre, t.unidad]]))
  return Array.from(new Set([...Object.keys(a), ...Object.keys(d)])).filter(k => a[k] != null || d[k] != null).map(k => {
    const [etiqueta, unidad, sentido]: [string, string, 1 | -1 | 0] = ETIQUETAS[k] || [unidades[k]?.[0] ?? k, unidades[k]?.[1] ?? '', 0]
    const x = a[k] ?? null, y = d[k] ?? null
    return { clave: k, etiqueta, unidad, antes: x, despues: y, diff: x !== null && y !== null ? Math.round((y - x) * 10) / 10 : null, sentido }
  })
}

/**
 * % graso estimado con la fórmula de la Marina de EE.UU. (Hodgdon y Beckett), solo con cinta
 * métrica: cuello y cintura (y cadera en mujeres) más la altura, todo en cm. Error típico de ±3–4
 * puntos frente a DEXA: sirve para seguir la tendencia, no como diagnóstico. null si los datos no cierran.
 */
export function grasaNavy(d: { sexo: 'masculino' | 'femenino'; altura: number; cuello?: number | null; cintura?: number | null; cadera?: number | null }): number | null {
  const { altura, cuello, cintura, cadera } = d
  if (!(altura >= 120 && altura <= 230) || !cuello || !cintura) return null
  let pct: number
  if (d.sexo === 'masculino') {
    if (cintura - cuello <= 0) return null
    pct = 495 / (1.0324 - 0.19077 * Math.log10(cintura - cuello) + 0.15456 * Math.log10(altura)) - 450
  } else {
    if (!cadera || cintura + cadera - cuello <= 0) return null
    pct = 495 / (1.29579 - 0.35004 * Math.log10(cintura + cadera - cuello) + 0.221 * Math.log10(altura)) - 450
  }
  return Number.isFinite(pct) && pct >= 2 && pct <= 70 ? Math.round(pct * 10) / 10 : null
}
