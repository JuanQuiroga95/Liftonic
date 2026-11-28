import { diasEntreFechas } from '../localDate.ts'

export const ANTICIPACION_PLAN = 7
export type PlanCliente = { plan_inicio?: string | null; plan_vence?: string | null; plan_meses?: number }
export function estadoPlanCliente(plan: PlanCliente, hoy: string) {
  if (!plan.plan_vence) return { estado: 'sin_fecha', dias: null, texto: 'Sin vencimiento cargado' } as const
  const dias = plan.plan_vence < hoy ? -diasEntreFechas(plan.plan_vence, hoy) : diasEntreFechas(hoy, plan.plan_vence)
  if (dias < 0) return { estado: 'vencido', dias, texto: `Plan vencido el ${plan.plan_vence.split('-').reverse().join('/')}` } as const
  if (dias === 0) return { estado: 'por_vencer', dias, texto: 'El plan vence hoy' } as const
  if (dias <= ANTICIPACION_PLAN) return { estado: 'por_vencer', dias, texto: `El plan vence en ${dias} ${dias === 1 ? 'día' : 'días'}` } as const
  if (plan.plan_inicio && plan.plan_inicio > hoy) return { estado: 'pendiente', dias, texto: `El plan comienza el ${plan.plan_inicio.split('-').reverse().join('/')}` } as const
  return { estado: 'vigente', dias, texto: `Plan vigente hasta el ${plan.plan_vence.split('-').reverse().join('/')}` } as const
}

/** Avisar una vez por etapa y vencimiento; una renovación genera nuevas claves. */
export function etapaAvisoPlan(plan: PlanCliente, hoy: string): string | null {
  const estado = estadoPlanCliente(plan, hoy)
  if (estado.dias === null || estado.dias > ANTICIPACION_PLAN) return null
  return estado.dias < 0 ? 'vencido' : estado.dias === 0 ? 'hoy' : 'proximo'
}
