export type ActividadCliente = { ultima_actividad: string | null; dias_sin_actividad: number | null; previstas: number; hechas: number }
export function estadoActividad(c: ActividadCliente): 'verde' | 'amarillo' | 'rojo' | 'gris' {
  if (c.dias_sin_actividad === null) return 'gris'
  if (c.dias_sin_actividad >= 7) return 'rojo'
  if (c.dias_sin_actividad >= 4 || c.hechas < c.previstas) return 'amarillo'
  return 'verde'
}
export const etiquetasActividad = { verde: 'Al día', amarillo: 'Seguimiento', rojo: 'Sin entrenar hace 7+ días', gris: 'Sin actividad registrada' }
export function cumplimiento(c: ActividadCliente) { return c.previstas ? Math.round(c.hechas / c.previstas * 100) : null }
