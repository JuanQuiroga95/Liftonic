// Caída de rendimiento de un cliente, a partir de lo que realmente levantó.
//
// Métrica: el 1RM estimado (rm1, que suma el RIR a las reps) de la MEJOR serie efectiva de cada
// ejercicio en cada sesión hecha. Se compara cada ejercicio consigo mismo, así que cambiar de rutina
// no genera alertas: un ejercicio nuevo no tiene base y uno que se dejó de hacer no tiene recientes.
//
// Criterio (conservador, para no alarmar de más):
//  - Recientes: las 2 últimas sesiones con ese ejercicio, la última dentro de los últimos 14 días.
//    Si no entrenó en dos semanas eso ya lo marca la inactividad; no es una caída.
//  - Base: hasta 4 sesiones anteriores del mismo ejercicio, mínimo 2, en los 42 días previos a la
//    primera reciente.
//  - Pausa: si entre la base y las recientes pasaron más de 21 días, volver más flojo después de un
//    descanso es esperable y no se cuenta.
//  - Descarga planificada: si el profe bajó los kg objetivo de las recientes un 10% o más respecto de
//    la base, la baja la pidió él y no se cuenta.
//  - Un ejercicio cae si las DOS recientes quedan al menos 10% por debajo del promedio de la base.
//  - El cliente entra en alerta si caen al menos 2 ejercicios y además son más de la mitad de los
//    comparables: un mal día en un solo ejercicio no alcanza.
// Sin ejercicios comparables el estado es 'sin_datos', que no es ni alerta ni "todo bien".
import { addDays, diasEntreFechas } from '../localDate.ts'
import { rm1 } from './fuerza.ts'

export const CRITERIO_RENDIMIENTO = {
  umbral: 0.10, recientes: 2, baseMin: 2, baseMax: 4,
  diasReciente: 14, diasBase: 42, pausaMax: 21, descargaPlanificada: 0.10, ejerciciosMin: 2,
} as const

export type SerieRendimiento = {
  sesion_id: number; fecha: string; ejercicio_id: number; ejercicio: string
  kg: number; reps: number; rir: number | null; tipo?: string | null; kg_obj?: number | null
}
export type EjercicioRendimiento = {
  ejercicio_id: number; ejercicio: string; base: number; reciente: number; cambio_pct: number
  sesiones_base: number; sesiones_recientes: number; desde: string; hasta: string; cae: boolean
}
export type Rendimiento = {
  estado: 'caida' | 'estable' | 'sin_datos'
  comparables: number
  caidas: EjercicioRendimiento[]
  ejercicios: EjercicioRendimiento[]
  motivo: string | null
}

const prom = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
const r1 = (n: number) => Math.round(n * 10) / 10
// Efectiva: no es de aproximación y quedó cerca del fallo. Una serie con RIR 5+ es una serie liviana
// a propósito (técnica, descarga) y su 1RM estimado subestima la fuerza real.
const efectiva = (s: SerieRendimiento) => s.tipo !== 'aproximacion' && (s.rir === null || s.rir <= 4)

export function rendimiento(series: SerieRendimiento[], hoy: string, c = CRITERIO_RENDIMIENTO): Rendimiento {
  const porEjercicio = new Map<number, Map<number, { fecha: string; rm: number; kgObj: number | null; nombre: string }>>()
  for (const s of series) {
    if (s.fecha > hoy || !efectiva(s)) continue
    const rm = rm1(s.kg, s.reps, s.rir)
    if (rm === null) continue
    const sesiones = porEjercicio.get(s.ejercicio_id) ?? new Map()
    porEjercicio.set(s.ejercicio_id, sesiones)
    const prev = sesiones.get(s.sesion_id)
    const kgObj = s.kg_obj ?? null
    sesiones.set(s.sesion_id, {
      fecha: s.fecha, nombre: s.ejercicio, rm: Math.max(prev?.rm ?? 0, rm),
      kgObj: prev?.kgObj != null && kgObj != null ? Math.max(prev.kgObj, kgObj) : prev?.kgObj ?? kgObj,
    })
  }
  const ejercicios: EjercicioRendimiento[] = []
  for (const [id, sesiones] of porEjercicio) {
    const orden = Array.from(sesiones.values()).sort((a, b) => a.fecha.localeCompare(b.fecha))
    if (orden.length < c.recientes + c.baseMin) continue
    const recientes = orden.slice(-c.recientes)
    if (diasEntreFechas(recientes.at(-1)!.fecha, hoy) > c.diasReciente) continue
    const desdeBase = addDays(recientes[0].fecha, -c.diasBase)
    const base = orden.slice(0, -c.recientes).filter(x => x.fecha >= desdeBase).slice(-c.baseMax)
    if (base.length < c.baseMin) continue
    if (diasEntreFechas(base.at(-1)!.fecha, recientes[0].fecha) > c.pausaMax) continue
    const objBase = base.map(x => x.kgObj).filter((v): v is number => v != null)
    const objRec = recientes.map(x => x.kgObj).filter((v): v is number => v != null)
    if (objBase.length && objRec.length && prom(objRec) <= prom(objBase) * (1 - c.descargaPlanificada)) continue
    const mBase = prom(base.map(x => x.rm)), mRec = prom(recientes.map(x => x.rm))
    ejercicios.push({
      ejercicio_id: id, ejercicio: recientes.at(-1)!.nombre, base: r1(mBase), reciente: r1(mRec),
      cambio_pct: r1((mRec / mBase - 1) * 100), sesiones_base: base.length, sesiones_recientes: recientes.length,
      desde: base[0].fecha, hasta: recientes.at(-1)!.fecha,
      cae: recientes.every(x => x.rm <= mBase * (1 - c.umbral)),
    })
  }
  ejercicios.sort((a, b) => a.cambio_pct - b.cambio_pct)
  const caidas = ejercicios.filter(e => e.cae)
  const alerta = caidas.length >= c.ejerciciosMin && caidas.length * 2 > ejercicios.length
  return {
    estado: !ejercicios.length ? 'sin_datos' : alerta ? 'caida' : 'estable',
    comparables: ejercicios.length, caidas, ejercicios,
    motivo: alerta ? `Bajó el 1RM estimado en ${caidas.length} de ${ejercicios.length} ejercicios comparables (${caidas.slice(0, 3).map(e => `${e.ejercicio} ${e.cambio_pct}%`).join(', ')})` : null,
  }
}
