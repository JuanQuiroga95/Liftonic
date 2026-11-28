// Intensidad relativa al RM: zonas de color para planificar y la alerta de "toca descarga".
import { addDays, diasEntreFechas } from '../localDate.ts'
import { lunesDe } from './sesiones.ts'
import { rm1 } from './fuerza.ts'

// Zonas por % del RM. El color acompaña siempre a un texto: nunca informa solo.
export const ZONAS = [
  { zona: 'liviana', desde: 0, etiqueta: 'Liviana', icono: '🟢' },
  { zona: 'moderada', desde: 60, etiqueta: 'Moderada', icono: '🟡' },
  { zona: 'pesada', desde: 70, etiqueta: 'Pesada', icono: '🟠' },
  { zona: 'maxima', desde: 80, etiqueta: 'Máxima', icono: '🔴' },
] as const
export type Zona = typeof ZONAS[number]['zona']
export function zonaIntensidad(pct: number | null | undefined) {
  if (pct === null || pct === undefined || !(pct > 0)) return null
  return [...ZONAS].reverse().find(z => pct >= z.desde)!
}
export const redondearCarga = (kg: number) => Math.round(kg * 2) / 2
export const kgDesdePct = (rm: number, pct: number) => redondearCarga(rm * pct / 100)
export const pctDesdeKg = (rm: number, kg: number) => Math.round(kg / rm * 100)

// ── Alerta de descarga ──────────────────────────────────────────────────────
// Criterio: por ejercicio, la intensidad de una semana es el promedio del % del RM de sus series
// efectivas realizadas. El RM de referencia es el último test de RM hecho hasta esa fecha; si no hay
// test, el mejor 1RM estimado de sus propias series con RIR cargado hasta ese día (sin RIR no hay
// estimación posible). Saltos y lanzamientos no entran: no se trabajan contra un RM. Alerta cuando acumula 3 semanas
// SEGUIDAS (calendario, lunes a domingo) en el umbral o por encima, y la última es la actual o la
// anterior. Una semana sin ese ejercicio corta la racha: no entrenarlo ya funciona como descarga.
export const CRITERIO_DESCARGA = { umbral: 80, semanas: 3 } as const

export type SerieIntensidad = { sesion_id: number; fecha: string; ejercicio_id: number; ejercicio: string; kg: number; reps: number; rir: number | null; tipo?: string | null }
export type TestRef = { ejercicio_id: number; realizado_el: string; rm_estimado: number }
export type SemanaIntensidad = { lunes: string; pct: number; series: number; ref: 'test' | 'estimado' }
export type EjercicioDescarga = { ejercicio_id: number; ejercicio: string; racha: number; semanas: SemanaIntensidad[] }
export type Descarga = { estado: 'descarga' | 'ok' | 'sin_datos'; ejercicios: EjercicioDescarga[]; motivo: string | null }

const efectiva = (s: SerieIntensidad) => s.tipo !== 'aproximacion' && (s.rir === null || s.rir <= 4) && s.kg > 0 && s.reps > 0

// Saltos, lanzamientos y pliometría se cargan livianos a propósito y se hacen a máxima velocidad,
// no cerca del fallo: no tienen un RM contra el cual medirse, así que no entran en la alerta.
export const esBalistico = (nombre: string) => /salt|jump|pliom|lanzam|throw|bound|brinco/i.test(nombre)

export function alertaDescarga(series: SerieIntensidad[], tests: TestRef[], hoy: string, c: { umbral: number; semanas: number } = CRITERIO_DESCARGA): Descarga {
  const lunesHoy = lunesDe(hoy)
  const porEj = new Map<number, SerieIntensidad[]>()
  for (const s of series) if (s.fecha <= hoy && !esBalistico(s.ejercicio)) porEj.set(s.ejercicio_id, [...(porEj.get(s.ejercicio_id) || []), s])
  const ejercicios: EjercicioDescarga[] = []
  for (const [id, todas] of porEj) {
    const orden = [...todas].sort((a, b) => a.fecha.localeCompare(b.fecha))
    const testsEj = tests.filter(t => t.ejercicio_id === id && t.rm_estimado > 0).sort((a, b) => a.realizado_el.localeCompare(b.realizado_el))
    const semanas = new Map<string, { suma: number; n: number; ref: 'test' | 'estimado' }>()
    for (const s of orden) {
      if (!efectiva(s)) continue
      const test = [...testsEj].reverse().find(t => t.realizado_el <= s.fecha)
      // Sin test, el RM sale de las propias series, y eso solo dice algo si se cargó el RIR: sin RIR
      // se asumía que cada serie fue al fallo, y 6 reps "al fallo" dan siempre 86 % (Brzycki),
      // pesara lo que pesara. Una serie sin RIR y sin test no tiene contra qué medirse.
      if (!test && s.rir === null) continue
      const ref = test ? test.rm_estimado : Math.max(0, ...orden.filter(x => x.fecha <= s.fecha && x.rir !== null).map(x => rm1(x.kg, x.reps, x.rir) ?? 0))
      if (!(ref > 0)) continue
      const lunes = lunesDe(s.fecha)
      const w = semanas.get(lunes) ?? { suma: 0, n: 0, ref: 'estimado' as const }
      w.suma += s.kg / ref * 100; w.n++; if (test) w.ref = 'test'
      semanas.set(lunes, w)
    }
    const lista = Array.from(semanas, ([lunes, w]) => ({ lunes, pct: Math.round(w.suma / w.n), series: w.n, ref: w.ref }))
      .sort((a, b) => a.lunes.localeCompare(b.lunes))
    if (!lista.length) continue
    // Racha hacia atrás desde la última semana con datos, si es la actual o la anterior.
    const ultima = lista.at(-1)!
    let racha = 0
    if (diasEntreFechas(ultima.lunes, lunesHoy) <= 7) {
      let esperado = ultima.lunes
      for (let i = lista.length - 1; i >= 0 && lista[i].lunes === esperado && lista[i].pct >= c.umbral; i--) { racha++; esperado = addDays(esperado, -7) }
    }
    ejercicios.push({ ejercicio_id: id, ejercicio: orden.at(-1)!.ejercicio, racha, semanas: lista.slice(-6) })
  }
  ejercicios.sort((a, b) => b.racha - a.racha || a.ejercicio.localeCompare(b.ejercicio))
  const alerta = ejercicios.filter(e => e.racha >= c.semanas)
  return {
    estado: !ejercicios.length ? 'sin_datos' : alerta.length ? 'descarga' : 'ok',
    ejercicios,
    motivo: alerta.length ? `${alerta.map(e => `${e.ejercicio}: ${e.racha} semanas seguidas al ${c.umbral}% del RM o más (${e.semanas.slice(-e.racha).map(w => `${w.pct}%`).join(', ')})`).join(' · ')}. Considerá una semana de descarga.` : null,
  }
}
