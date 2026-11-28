import { formatoKg } from './entreno.ts'

// Textos de las push de fitness. Se rotan con una semilla estable (la fecha) para que no suenen
// siempre igual, pero dos corridas del cron el mismo día elijan el mismo texto.
const VARIANTES = {
  recordatorio: ['Hoy te toca {t} 💪 ¿Arrancamos?', '{t} te espera hoy. ¡Vamos!', 'Día de {t} 🔥 Tu profe ya te dejó todo listo.', 'Hoy entrenás {t}. Un paso más 💪'],
  rescate: ['Todavía estás a tiempo de sumar el día de hoy 💪', '¿Hacemos {t} antes de que termine el día?', 'Un rato alcanza: {t} sigue esperándote.'],
  cambios: ['Tu profe te armó la semana 📋', 'Tenés entrenamiento nuevo cargado 💪', 'Tu profe actualizó tu plan. Mirá qué te toca.'],
} as const
export type TipoVariante = keyof typeof VARIANTES

export function semilla(texto: string): number {
  let h = 0
  for (let i = 0; i < texto.length; i++) h = (h * 31 + texto.charCodeAt(i)) >>> 0
  return h
}
export function variante(tipo: TipoVariante, clave: string, datos: Record<string, string> = {}): string {
  const lista = VARIANTES[tipo]
  return lista[semilla(`${tipo}:${clave}`) % lista.length].replace(/\{(\w+)\}/g, (_, k) => datos[k] ?? '')
}

export type PrefsFit = { push: boolean; recordatorio: boolean; hora_recordatorio: string; rescate: boolean; hora_rescate: string; logros: boolean; cambios: boolean; resumen: boolean; hora_resumen: string }
export const PREFS_FIT_DEFECTO: PrefsFit = { push: true, recordatorio: true, hora_recordatorio: '08:00', rescate: true, hora_rescate: '19:00', logros: true, cambios: true, resumen: true, hora_resumen: '20:00' }

export type Aviso = { tipo: string; title: string; body: string; url: string }
/**
 * Qué push le corresponden a un cliente en esta corrida del cron (cada 30 min, hora redondeada).
 * El rescate va una sola vez y solo si la sesión de hoy sigue planificada sin hacer.
 */
export function avisosDelMomento(p: { ahora: string; hoy: string; esDomingo: boolean; prefs: PrefsFit; sesionHoy: { titulo: string; estado: string } | null; semana?: { dias: number; kg: number; records: number } }): Aviso[] {
  const { prefs, sesionHoy } = p
  if (!prefs.push) return []
  const out: Aviso[] = []
  const pendiente = !!sesionHoy && sesionHoy.estado !== 'hecha'
  if (pendiente && prefs.recordatorio && p.ahora === prefs.hora_recordatorio)
    out.push({ tipo: 'fit_recordatorio', title: 'Entrenamiento de hoy', body: variante('recordatorio', p.hoy, { t: sesionHoy!.titulo }), url: '/dashboard/alumno/fitness' })
  if (pendiente && prefs.rescate && p.ahora === prefs.hora_rescate && sesionHoy!.estado === 'planificada')
    out.push({ tipo: 'fit_rescate', title: '¿Entrenamos?', body: variante('rescate', p.hoy, { t: sesionHoy!.titulo }), url: '/dashboard/alumno/fitness' })
  if (p.esDomingo && prefs.resumen && p.ahora === prefs.hora_resumen && p.semana && p.semana.dias > 0)
    out.push({ tipo: 'fit_resumen', title: 'Tu semana 📊', url: '/dashboard/alumno/fitness',
      body: `${p.semana.dias} ${p.semana.dias === 1 ? 'día entrenado' : 'días entrenados'} · ${formatoKg(p.semana.kg)} kg${p.semana.records ? ` · ${p.semana.records} ${p.semana.records === 1 ? 'récord' : 'récords'} 🏆` : ''}` })
  return out
}

/** Aviso al profe cuando un cliente cierra la sesión; RPE ≥ 9 o un comentario piden que lo mire. */
export function avisoProfe(d: { cliente: string; titulo: string; rpe: number; comentario?: string | null }): Aviso {
  const alerta = d.rpe >= 9
  return {
    tipo: 'fit_profe_sesion', url: '/dashboard/profesor/fitness',
    title: alerta ? `⚠️ ${d.cliente} terminó con RPE ${d.rpe}` : `✅ ${d.cliente} terminó ${d.titulo}`,
    body: [alerta ? d.titulo : `RPE ${d.rpe}`, d.comentario ? `“${d.comentario.slice(0, 120)}”` : ''].filter(Boolean).join(' · '),
  }
}
