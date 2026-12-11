import { addDays } from '../localDate.ts'
import { lunesDe } from './sesiones.ts'
import { rm1 } from './fuerza.ts'
import { formatoKg } from './entreno.ts'
import { xpTotal } from './rangos.ts'
import { volumenDe } from './seriesExtra.ts'

export type SesionHist = { id: number; fecha: string; estado: string; titulo?: string }
// `volumen` lo calcula historialCliente con lados y sub-series; `asistencia` es la ayuda original de un asistido
// (en esos, `kg` ya es la carga neta). Las filas viejas o sin migrar no los traen y vale kg × reps.
export type SerieHist = { sesion_id: number; fecha: string; ejercicio_id: number; ejercicio: string; kg: number; reps: number; rir: number | null; volumen?: number; asistencia?: number }
export type RecordEvento = { tipo: 'kg' | '1rm' | 'reps'; ejercicio_id: number; ejercicio: string; fecha: string; sesion_id: number; kg: number; reps: number; valor: number }
export type Medalla = { codigo: string; titulo: string; fecha: string }

/**
 * Racha en semanas, no en días corridos: el descanso es parte del plan. Una semana cuenta si
 * hizo todo lo que el profe le planificó. Las semanas sin sesiones (vacaciones) no cortan ni
 * suman. La semana en curso suma recién al completarse, y solo corta si ya dejó pasar una.
 */
export function rachas(sesiones: Pick<SesionHist, 'fecha' | 'estado'>[], hoy: string) {
  const semanas = new Map<string, Pick<SesionHist, 'fecha' | 'estado'>[]>()
  for (const s of sesiones) { const l = lunesDe(s.fecha); semanas.set(l, [...(semanas.get(l) || []), s]) }
  const actual = lunesDe(hoy)
  let racha = 0, maxima = 0
  const hitos: { semana: string; racha: number }[] = []
  for (const semana of Array.from(semanas.keys()).sort()) {
    if (semana > actual) break
    const lista = semanas.get(semana)!
    const completa = lista.every(s => s.estado === 'hecha')
    const fallo = semana < actual ? !completa : lista.some(s => s.fecha < hoy && s.estado !== 'hecha')
    if (fallo) racha = 0
    else if (completa) { racha++; maxima = Math.max(maxima, racha); hitos.push({ semana, racha }) }
  }
  return { actual: racha, maxima, hitos }
}

/** Sesiones hechas sobre planificadas de los últimos 28 días; la de hoy sin hacer todavía no resta. */
export function adherencia(sesiones: Pick<SesionHist, 'fecha' | 'estado'>[], hoy: string, dias = 28): number | null {
  const desde = addDays(hoy, -(dias - 1))
  const lista = sesiones.filter(s => s.fecha >= desde && s.fecha <= hoy && !(s.fecha === hoy && s.estado !== 'hecha'))
  return lista.length ? Math.round(lista.filter(s => s.estado === 'hecha').length / lista.length * 100) : null
}

/**
 * Línea de tiempo de récords. La primera vez que hace un ejercicio es la base, no un récord.
 * Por sesión y ejercicio se festeja una sola cosa (kilos > 1RM > reps), para no avisar tres veces lo mismo.
 */
export function records(series: SerieHist[]): RecordEvento[] {
  const orden = [...series].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.sesion_id - b.sesion_id)
  const previo = new Map<number, { kg: number; rm: number; reps: Map<number, number> }>()
  const eventos: RecordEvento[] = []
  let i = 0
  while (i < orden.length) {
    const sesion = orden[i].sesion_id
    const grupo: SerieHist[] = []
    while (i < orden.length && orden[i].sesion_id === sesion) grupo.push(orden[i++])
    const porEjercicio = new Map<number, SerieHist[]>()
    for (const s of grupo) porEjercicio.set(s.ejercicio_id, [...(porEjercicio.get(s.ejercicio_id) || []), s])
    for (const [id, lista] of Array.from(porEjercicio)) {
      const validas = lista.filter(s => s.kg > 0 && s.reps > 0)
      if (!validas.length) continue
      const p = previo.get(id)
      const top = validas.reduce((a, b) => b.kg > a.kg || (b.kg === a.kg && b.reps > a.reps) ? b : a)
      const conRm = validas.map(s => ({ s, rm: rm1(s.kg, s.reps, s.rir) ?? 0 }))
      const mejorRm = conRm.reduce((a, b) => b.rm > a.rm ? b : a)
      if (p) {
        const base = { ejercicio_id: id, ejercicio: top.ejercicio, fecha: top.fecha, sesion_id: sesion }
        if (top.kg > p.kg) eventos.push({ ...base, tipo: 'kg', kg: top.kg, reps: top.reps, valor: top.kg })
        else if (mejorRm.rm > p.rm) eventos.push({ ...base, tipo: '1rm', kg: mejorRm.s.kg, reps: mejorRm.s.reps, valor: mejorRm.rm })
        else {
          const r = validas.find(s => (p.reps.get(s.kg) ?? Infinity) < s.reps)
          if (r) eventos.push({ ...base, tipo: 'reps', kg: r.kg, reps: r.reps, valor: r.reps })
        }
      }
      const nuevo = p || { kg: 0, rm: 0, reps: new Map<number, number>() }
      nuevo.kg = Math.max(nuevo.kg, top.kg); nuevo.rm = Math.max(nuevo.rm, mejorRm.rm)
      for (const s of validas) nuevo.reps.set(s.kg, Math.max(nuevo.reps.get(s.kg) || 0, s.reps))
      previo.set(id, nuevo)
    }
  }
  return eventos
}

export function textoRecord(r: RecordEvento): string {
  if (r.tipo === 'kg') return `Nuevo récord en ${r.ejercicio}: ${formatoKg(r.kg)} kg`
  if (r.tipo === '1rm') return `${r.ejercicio}: tu 1RM estimado sube a ${formatoKg(r.valor)} kg`
  return `${r.ejercicio}: ${r.reps} reps con ${formatoKg(r.kg)} kg, tu mejor marca`
}

const EQUIVALENCIAS: [number, string, string][] = [
  [400000, 'avión Boeing 747', 'aviones Boeing 747'], [150000, 'ballena azul', 'ballenas azules'],
  [12000, 'colectivo', 'colectivos'], [6000, 'elefante africano', 'elefantes africanos'],
  [1500, 'auto', 'autos'], [500, 'piano de cola', 'pianos de cola'], [100, 'heladera', 'heladeras'],
]
/** El próximo objeto de la lista: «te faltan 530 kg para un auto». null pasado el último. */
export function siguienteHito(kg: number): { nombre: string; kg: number; falta: number } | null {
  const e = [...EQUIVALENCIAS].reverse().find(([peso]) => kg < peso)
  return e ? { nombre: e[1], kg: e[0], falta: Math.round(e[0] - kg) } : null
}

/** "Levantaste 3,2 autos": la equivalencia más grande que entra al menos una vez. */
export function equivalencia(kg: number): string | null {
  const e = EQUIVALENCIAS.find(([peso]) => kg >= peso)
  if (!e) return null
  const n = kg / e[0]
  return n < 1.05 ? `un ${e[1]}` : `${n < 10 ? n.toFixed(1).replace('.', ',') : Math.round(n)} ${e[2]}`
}

const MEDALLAS: [string, string][] = [
  ['primera_sesion', 'Primera sesión'], ['sesiones_10', '10 sesiones'], ['sesiones_50', '50 sesiones'], ['sesiones_100', '100 sesiones'],
  ['racha_4', '4 semanas sin faltar'], ['racha_12', '12 semanas sin faltar'], ['toneladas_10', '10 toneladas levantadas'],
  ['toneladas_100', '100 toneladas levantadas'], ['primer_record', 'Primer récord'],
]
export const TITULO_MEDALLA: Record<string, string> = Object.fromEntries(MEDALLAS)

/** Medallas con la fecha en que se ganaron, recalculadas desde el historial (nada que desincronizar). */
export function medallas(sesiones: SesionHist[], series: SerieHist[], hoy: string): Medalla[] {
  const hechas = sesiones.filter(s => s.estado === 'hecha').sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id)
  const out: Medalla[] = []
  const dar = (codigo: string, fecha?: string) => { if (fecha) out.push({ codigo, titulo: TITULO_MEDALLA[codigo], fecha }) }
  dar('primera_sesion', hechas[0]?.fecha); dar('sesiones_10', hechas[9]?.fecha); dar('sesiones_50', hechas[49]?.fecha); dar('sesiones_100', hechas[99]?.fecha)
  // La racha se gana al completar la semana: la fecha es la última sesión hecha de esa semana.
  const { hitos } = rachas(sesiones, hoy)
  const fechaHito = (n: number) => { const h = hitos.find(x => x.racha === n); if (!h) return undefined
    return hechas.filter(s => s.fecha >= h.semana && s.fecha <= addDays(h.semana, 6)).at(-1)?.fecha }
  dar('racha_4', fechaHito(4)); dar('racha_12', fechaHito(12))
  const porFecha = [...series].sort((a, b) => a.fecha.localeCompare(b.fecha))
  let acumulado = 0, t10: string | undefined, t100: string | undefined
  for (const s of porFecha) { acumulado += volumenDe(s); if (!t10 && acumulado >= 10000) t10 = s.fecha; if (!t100 && acumulado >= 100000) t100 = s.fecha }
  dar('toneladas_10', t10); dar('toneladas_100', t100)
  dar('primer_record', records(series)[0]?.fecha)
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha))
}

export function resumenProgreso(sesiones: SesionHist[], series: SerieHist[], hoy: string) {
  const hechas = sesiones.filter(s => s.estado === 'hecha')
  const lunes = lunesDe(hoy), mes = hoy.slice(0, 7)
  const kgTotal = series.reduce((t, s) => t + volumenDe(s), 0)
  const kgSemana = series.filter(s => s.fecha >= lunes && s.fecha <= hoy).reduce((t, s) => t + volumenDe(s), 0)
  const r = rachas(sesiones, hoy)
  const recs = records(series)
  return {
    racha: r.actual, rachaMaxima: r.maxima,
    diasTotal: new Set(hechas.map(s => s.fecha)).size, diasMes: new Set(hechas.filter(s => s.fecha.startsWith(mes)).map(s => s.fecha)).size,
    adherencia: adherencia(sesiones, hoy), kgTotal: Math.round(kgTotal), kgSemana: Math.round(kgSemana), equivalencia: equivalencia(kgTotal),
    records: [...recs].reverse(), medallas: medallas(sesiones, series, hoy),
    // La XP del rango (src/lib/fit/rangos.ts): se recalcula del historial, como las medallas.
    xp: xpTotal({ sesionesHechas: hechas.length, series: series.length, records: recs.length, semanasCumplidas: r.hitos.length }),
    hito: siguienteHito(kgTotal),
  }
}

/** Resumen de una semana (lunes a domingo) para la push de los domingos y la tarjeta compartible. */
export function resumenSemana(sesiones: SesionHist[], series: SerieHist[], lunes: string) {
  const domingo = addDays(lunes, 6)
  const dentro = (f: string) => f >= lunes && f <= domingo
  return {
    dias: new Set(sesiones.filter(s => s.estado === 'hecha' && dentro(s.fecha)).map(s => s.fecha)).size,
    kg: Math.round(series.filter(s => dentro(s.fecha)).reduce((t, s) => t + volumenDe(s), 0)),
    records: records(series).filter(r => dentro(r.fecha)).length,
    // El volumen de cada día, de lunes a domingo, para las barras del perfil.
    porDia: Array.from({ length: 7 }, (_, i) => Math.round(series.filter(s => s.fecha === addDays(lunes, i)).reduce((t, s) => t + volumenDe(s), 0))),
  }
}
