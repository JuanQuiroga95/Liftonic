import { addDays } from '../localDate.ts'
export type IngredienteCompra = { nombre: string; cantidad: number; unidad: string }
type PlanCompra = { desde: string; hasta: string | null; comidas: { titulo: string; ingredientes?: IngredienteCompra[] }[] }
export function listaCompras(planes: PlanCompra[], lunes: string) {
  const items = new Map<string, IngredienteCompra>(), pendientes = new Set<string>()
  let dias = 0
  for (let i = 0; i < 7; i++) {
    const fecha = addDays(lunes, i)
    const plan = planes.filter(p => p.desde <= fecha && (!p.hasta || p.hasta >= fecha)).sort((a, b) => b.desde.localeCompare(a.desde))[0]
    if (!plan) continue
    dias++
    for (const comida of plan.comidas) {
      if (!comida.ingredientes?.length) pendientes.add(comida.titulo)
      for (const ingrediente of comida.ingredientes || []) {
        const nombre = ingrediente.nombre.trim(), unidad = ingrediente.unidad.trim()
        const key = `${nombre.toLocaleLowerCase('es')}|${unidad.toLocaleLowerCase('es')}`
        const item = items.get(key) || { nombre, unidad, cantidad: 0 }
        item.cantidad += ingrediente.cantidad; items.set(key, item)
      }
    }
  }
  return { dias, pendientes: Array.from(pendientes), items: Array.from(items.values()).map(i => ({ ...i, cantidad: Math.round(i.cantidad * 100) / 100 })).sort((a, b) => a.nombre.localeCompare(b.nombre)) }
}
