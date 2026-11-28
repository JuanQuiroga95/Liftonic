export const DURACIONES_PLAN = [{ meses: 0, nombre: 'Personalizado' }, { meses: 1, nombre: 'Mensual' }, { meses: 2, nombre: 'Bimestral' }, { meses: 3, nombre: 'Trimestral' }, { meses: 6, nombre: 'Semestral' }]

/** Conserva el dia cuando existe; 31 de enero + un mes termina en febrero. */
export function sumarMesesPlan(fecha: string, meses: number): string {
  const [y, m, d] = fecha.split('-').map(Number)
  const destino = new Date(Date.UTC(y, m - 1 + meses, 1))
  const ultimo = new Date(Date.UTC(destino.getUTCFullYear(), destino.getUTCMonth() + 1, 0)).getUTCDate()
  destino.setUTCDate(Math.min(d, ultimo))
  return destino.toISOString().slice(0, 10)
}
export function fechasRenovadas(plan: { plan_inicio?: string | null; plan_vence?: string | null; plan_meses: number }, hoy: string) {
  const vigente = !!plan.plan_vence && plan.plan_vence >= hoy
  return { plan_inicio: vigente ? plan.plan_inicio || hoy : hoy, plan_vence: sumarMesesPlan(vigente ? plan.plan_vence! : hoy, plan.plan_meses) }
}
