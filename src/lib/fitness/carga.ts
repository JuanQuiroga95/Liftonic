import { calcACWR, type ACWRResult } from '../acwr.ts'
import { resumenSemanal, cambioSemanal, type ResumenSemanal } from '../monotonia.ts'
import { addDays, diasEntreFechas, parseLocalDate } from '../localDate.ts'
import { lunesDe } from './sesiones.ts'
import { rm1 } from './fuerza.ts'
import type { SerieHist } from './logros.ts'
import { volumenDe } from './seriesExtra.ts'

// Control de carga de UN cliente. Reusa las mismas fórmulas del plantel (ACWR, monotonía,
// strain) con una serie de un solo sujeto, y suma lo propio del gimnasio: volumen por grupo.
export type SesionCarga = { id: number; fecha: string; estado: string; rpe_sesion: number | null; duracion_real_min: number | null }
export type SerieCarga = SerieHist & { grupo?: string | null; secundarios?: string[] | null; tipo?: string }
export type RpeHist = { sesion_id: number; fecha: string; ejercicio_id: number; ejercicio: string; rpe: number }

/** sRPE de Foster: RPE de la sesión × minutos. Sin alguno de los dos no hay carga que inventar. */
export const srpe = (s: Pick<SesionCarga, 'estado' | 'rpe_sesion' | 'duracion_real_min'>) =>
  s.estado === 'hecha' && s.rpe_sesion && s.duracion_real_min ? Math.round(s.rpe_sesion * s.duracion_real_min) : 0

export type SemanaCarga = ResumenSemanal & { lunes: string; cambio: number | null; sesiones: number }
export function cargaInterna(sesiones: SesionCarga[], hoy: string, semanas = 8): { acwr: ACWRResult; semanas: SemanaCarga[] } {
  const logs = sesiones.filter(s => srpe(s) > 0).map(s => ({ fecha: s.fecha, carga_ua: srpe(s) }))
  const actual = lunesDe(hoy)
  const out: SemanaCarga[] = []
  for (let k = semanas - 1; k >= 0; k--) {
    const lunes = addDays(actual, -7 * k)
    const cargas = Array.from({ length: 7 }, (_, d) => logs.filter(l => l.fecha === addDays(lunes, d)).reduce((t, l) => t + l.carga_ua, 0))
    const dias = k === 0 ? diasEntreFechas(lunes, hoy) + 1 : 7
    const r = resumenSemanal(cargas, dias)
    out.push({ ...r, lunes, sesiones: sesiones.filter(s => s.estado === 'hecha' && s.fecha >= lunes && s.fecha <= addDays(lunes, 6)).length,
      cambio: out.length ? cambioSemanal(r.cargaTotal, out[out.length - 1].cargaTotal) : null })
  }
  return { acwr: calcACWR(logs, parseLocalDate(hoy)), semanas: out }
}

/** Serie efectiva: no es de aproximación y quedó cerca del fallo (RIR ≤ 4). Sin RIR registrado, se confía en el tipo. */
export const esEfectiva = (s: Pick<SerieCarga, 'tipo' | 'rir'>) => s.tipo !== 'aproximacion' && (s.rir === null || s.rir === undefined || s.rir <= 4)

export type Banda = 'bajo' | 'optimo' | 'alto'
export const BANDA_DEFECTO = { min: 10, max: 20 }
export const banda = (n: number, b = BANDA_DEFECTO): Banda => n < b.min ? 'bajo' : n > b.max ? 'alto' : 'optimo'

const enSemana = (fecha: string, lunes: string) => fecha >= lunes && fecha <= addDays(lunes, 6)

/** Series realizadas de trabajo, sin ponderar por RIR ni duplicar el volumen en secundarios. */
export function volumenPorGrupo(series: SerieCarga[], lunes: string) {
  const grupos = new Map<string, { grupo: string; series: number; secundarias: number; volumen: number }>()
  const fila = (grupo: string) => {
    if (!grupos.has(grupo)) grupos.set(grupo, { grupo, series: 0, secundarias: 0, volumen: 0 })
    return grupos.get(grupo)!
  }
  for (const s of series) {
    if (!enSemana(s.fecha, lunes) || s.tipo === 'aproximacion' || s.reps <= 0) continue
    const principal = s.grupo?.trim() || 'Sin grupo'
    const g = fila(principal)
    g.series++; g.volumen += volumenDe(s)
    for (const secundario of new Set(s.secundarios || [])) if (secundario && secundario !== principal) fila(secundario).secundarias++
  }
  return Array.from(grupos.values()).map(g => ({ ...g, volumen: Math.round(g.volumen * 10) / 10 })).sort((a, b) => b.series - a.series || a.grupo.localeCompare(b.grupo))
}

/** Series efectivas por grupo muscular en la semana: el principal suma 1 y cada secundario 0,5. */
export function seriesPorGrupo(series: SerieCarga[], lunes: string, b = BANDA_DEFECTO) {
  const total = new Map<string, number>()
  for (const s of series) {
    if (!enSemana(s.fecha, lunes) || !esEfectiva(s)) continue
    if (s.grupo) total.set(s.grupo, (total.get(s.grupo) || 0) + 1)
    for (const g of s.secundarios || []) if (g !== s.grupo) total.set(g, (total.get(g) || 0) + 0.5)
  }
  return Array.from(total, ([grupo, n]) => ({ grupo, series: n, banda: banda(n, b) })).sort((a, b) => b.series - a.series || a.grupo.localeCompare(b.grupo))
}

const media = (xs: number[]) => xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length * 10) / 10 : null

export type FilaCuadro = {
  ejercicio_id: number; ejercicio: string; grupo: string; series_efectivas: number; series_totales: number; reps: number
  tonelaje: number; kg_max: number; rm1: number | null; pct_1rm: number | null; rir_medio: number | null; rpe: number | null
  tonelaje_prev: number; cambio: number | null
}
/**
 * Cuadro resumen por ejercicio de una semana. El %1RM se calcula contra el mejor 1RM estimado
 * que tenía hasta esa semana (el propio historial), no contra un test que quizás nunca hizo.
 * Columnas pensadas para cambiar sin tocar la pantalla cuando llegue el Excel de referencia.
 */
export function cuadroSemana(series: SerieCarga[], rpes: RpeHist[], lunes: string): FilaCuadro[] {
  const domingo = addDays(lunes, 6), previo = addDays(lunes, -7)
  const ids = Array.from(new Set(series.filter(s => enSemana(s.fecha, lunes)).map(s => s.ejercicio_id)))
  return ids.map(id => {
    const todas = series.filter(s => s.ejercicio_id === id)
    const semana = todas.filter(s => enSemana(s.fecha, lunes))
    const ref = Math.max(0, ...todas.filter(s => s.fecha <= domingo).map(s => rm1(s.kg, s.reps, s.rir) ?? 0))
    const efectivas = semana.filter(esEfectiva)
    const ton = (xs: SerieCarga[]) => Math.round(xs.reduce((t, s) => t + volumenDe(s), 0))
    const tonelaje = ton(semana), tonelaje_prev = ton(todas.filter(s => enSemana(s.fecha, previo)))
    const rmSemana = Math.max(0, ...semana.map(s => rm1(s.kg, s.reps, s.rir) ?? 0))
    return {
      ejercicio_id: id, ejercicio: semana[0].ejercicio, grupo: semana[0].grupo || 'Sin grupo',
      series_efectivas: efectivas.length, series_totales: semana.length, reps: semana.reduce((t, s) => t + s.reps, 0),
      tonelaje, kg_max: Math.max(...semana.map(s => s.kg)), rm1: rmSemana || null,
      pct_1rm: ref ? media(efectivas.filter(s => s.kg > 0).map(s => s.kg / ref * 100)) : null,
      rir_medio: media(semana.filter(s => s.rir !== null).map(s => s.rir!)),
      rpe: media(rpes.filter(r => r.ejercicio_id === id && enSemana(r.fecha, lunes)).map(r => r.rpe)),
      tonelaje_prev, cambio: cambioSemanal(tonelaje, tonelaje_prev),
    }
  }).sort((a, b) => a.grupo.localeCompare(b.grupo) || a.ejercicio.localeCompare(b.ejercicio))
}

/** Mejor 1RM estimado por sesión, para ver la curva de cada ejercicio. */
export function evolucion1RM(series: SerieCarga[], ejercicioId: number) {
  const porSesion = new Map<number, { fecha: string; rm1: number }>()
  for (const s of series) {
    if (s.ejercicio_id !== ejercicioId) continue
    const v = rm1(s.kg, s.reps, s.rir)
    if (v && v > (porSesion.get(s.sesion_id)?.rm1 ?? 0)) porSesion.set(s.sesion_id, { fecha: s.fecha, rm1: v })
  }
  return Array.from(porSesion.values()).sort((a, b) => a.fecha.localeCompare(b.fecha))
}

/** "Lo que más le costó": RPE por ejercicio del período, de mayor a menor. */
export function rankingRpe(rpes: RpeHist[], desde: string, hasta: string) {
  return rpes.filter(r => r.fecha >= desde && r.fecha <= hasta).sort((a, b) => b.rpe - a.rpe || b.fecha.localeCompare(a.fecha))
}
