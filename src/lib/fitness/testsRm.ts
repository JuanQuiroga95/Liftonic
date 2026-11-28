// Test de RM: el profe elige un ejercicio y un peso; el cliente (o el profe, si lo tomó en persona)
// carga cuántas repeticiones logró y se estima el 1RM con la misma fórmula del resto de la app
// (rm1: Brzycki hasta 10 reps, Epley de 11 a 30). Con más de 30 reps ninguna fórmula es confiable:
// el test se guarda igual pero sin estimación, nunca con un número inventado.
import { z } from 'zod'
import { rm1 } from './fuerza.ts'

export const FIT_TESTS_RM_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS fit_tests_rm (
    id SERIAL PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE,
    profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), gym_id INTEGER NULL,
    ejercicio_id INTEGER NOT NULL REFERENCES fit_ejercicios(id),
    kg NUMERIC NOT NULL CHECK (kg > 0 AND kg <= 1000), reps INTEGER CHECK (reps BETWEEN 1 AND 100),
    rm_estimado NUMERIC, nota TEXT, asignado_el DATE NOT NULL DEFAULT CURRENT_DATE, realizado_el DATE,
    cargado_por INTEGER REFERENCES usuarios(id), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_fit_tests_rm_cliente ON fit_tests_rm(cliente_id,ejercicio_id,realizado_el)`,
]

export const REPS_MAX_ESTIMABLE = 30
export const asignarTestSchema = z.object({
  cliente_id: z.number().int().positive(), ejercicio_id: z.number().int().positive(),
  kg: z.number().positive().max(1000), nota: z.string().trim().max(500).default(''),
})
export const resultadoTestSchema = z.object({ id: z.number().int().positive(), reps: z.number().int().min(1).max(100) })

/** 1RM estimado de un test, o null si las reps quedan fuera del rango confiable. */
export function estimarRm(kg: number, reps: number): number | null {
  if (!(kg > 0) || !Number.isInteger(reps) || reps < 1 || reps > REPS_MAX_ESTIMABLE) return null
  return rm1(kg, reps)
}

/** Cuántos kg corresponden a cada % del RM, redondeado a 0,5 kg: para planificar cargas desde el test. */
export const cargasPorcentaje = (rm: number, pcts = [95, 90, 85, 80, 75, 70, 65, 60]) =>
  pcts.map(p => ({ pct: p, kg: Math.round(rm * p / 100 * 2) / 2 }))

export type TestRm = {
  id: number; ejercicio_id: number; ejercicio: string; kg: number; reps: number | null; rm_estimado: number | null
  nota: string | null; asignado_el: string; realizado_el: string | null
}
/** Por ejercicio: el último RM realizado y el anterior, para ver si subió. Los pendientes no cuentan. */
export function ultimosPorEjercicio(tests: TestRm[]) {
  const por = new Map<number, TestRm[]>()
  for (const t of tests) if (t.realizado_el && t.rm_estimado !== null) por.set(t.ejercicio_id, [...(por.get(t.ejercicio_id) || []), t])
  return Array.from(por.values()).map(lista => {
    const orden = [...lista].sort((a, b) => b.realizado_el!.localeCompare(a.realizado_el!) || b.id - a.id)
    const [ultimo, anterior] = orden
    return { ejercicio_id: ultimo.ejercicio_id, ejercicio: ultimo.ejercicio, ultimo, anterior: anterior ?? null,
      cambio: anterior?.rm_estimado ? Math.round((ultimo.rm_estimado! - anterior.rm_estimado) * 10) / 10 : null, historial: orden }
  }).sort((a, b) => a.ejercicio.localeCompare(b.ejercicio))
}
