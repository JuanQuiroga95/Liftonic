import { addDays } from '../localDate.ts'

// ─── Variedad: no repetir la semana pasada ───────────────────────────────────
// El profe pidió que la app le avise cuando arma una sesión con ejercicios que
// el cliente ya hizo la semana anterior, para no caer siempre en los mismos y
// meter variantes. «La semana anterior» son los 7 días antes de la sesión: así
// una del lunes mira el lunes pasado y no solo desde el lunes de esta semana.

export type Variante = { id: number; nombre: string; video_url: string | null; video_tipo: string | null }
export type UsoReciente = { ejercicio_id: number; nombre: string; fecha: string; variantes: Variante[] }

/** Los 7 días anteriores a la sesión, sin contar el de la sesión. */
export function semanaAnterior(fecha: string): { desde: string; hasta: string } {
  return { desde: addDays(fecha, -7), hasta: addDays(fecha, -1) }
}

/**
 * Los ejercicios del plan que el cliente ya hizo esa semana, uno por ejercicio
 * y en el orden en que aparecen en la sesión. Las variantes que se ofrecen no
 * pueden ser algo que ya está en el plan: sería cambiar uno repetido por otro.
 */
export function repetidosDeLaSemana(plan: { bloques: { ejercicios: { ejercicio_id: number }[] }[] }, recientes: UsoReciente[]): UsoReciente[] {
  const enPlan = plan.bloques.flatMap(b => b.ejercicios.map(e => Number(e.ejercicio_id)))
  const porId = new Map(recientes.map(r => [Number(r.ejercicio_id), r]))
  const vistos = new Set<number>()
  const out: UsoReciente[] = []
  for (const id of enPlan) {
    const r = porId.get(id)
    if (!r || vistos.has(id)) continue
    vistos.add(id)
    out.push({ ...r, variantes: r.variantes.filter(v => !enPlan.includes(Number(v.id))) })
  }
  return out
}
