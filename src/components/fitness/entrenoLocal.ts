'use client'
import type { Registro } from '@/lib/fitness/entreno'

// El gimnasio suele tener mala señal: cada cambio se guarda primero en el celu y después se
// manda. La clave lleva la cuenta para que un celu compartido no mezcle entrenamientos.
const PREFIJO = 'fit-entreno:'
const clave = (userId: number, sesionId: number) => `${PREFIJO}${userId}:${sesionId}`

export function leerLocal(userId: number, sesionId: number): Registro | null {
  try { const v = localStorage.getItem(clave(userId, sesionId)); return v ? JSON.parse(v) : null } catch { return null }
}
export function guardarLocal(userId: number, r: Registro) {
  try { localStorage.setItem(clave(userId, r.sesion_id), JSON.stringify(r)) } catch { /* sin espacio: queda solo en memoria */ }
}
export function borrarLocal(userId: number, sesionId: number) {
  try { localStorage.removeItem(clave(userId, sesionId)) } catch { /* nada que limpiar */ }
}

export class SinSenal extends Error { constructor() { super('Sin señal: queda guardado en el celu y se envía solo.') } }

/** Devuelve el estado del servidor; distingue "no hay red" (reintentar) de un rechazo (mostrar). */
export type Logros = { records: string[]; medallas: string[] } | null
export async function enviar(r: Registro): Promise<{ estado: 'guardada' | 'hecha' | 'cerrada'; logros: Logros }> {
  let res: Response
  try {
    res = await fetch('/api/fitness/entreno', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r) })
  } catch { throw new SinSenal() }
  const d = await res.json().catch(() => ({}))
  if (res.status >= 500 && res.status !== 503) throw new SinSenal()
  if (!res.ok) throw new Error(d.error || 'No se pudo guardar el entrenamiento.')
  return { estado: d.estado, logros: d.logros || null }
}

/** Manda los entrenamientos terminados que quedaron sin enviar (se cerró la app sin señal). */
export async function enviarPendientes(userId: number) {
  let claves: string[] = []
  try { claves = Object.keys(localStorage).filter(k => k.startsWith(`${PREFIJO}${userId}:`)) } catch { return }
  for (const k of claves) {
    const r: Registro | null = (() => { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch { return null } })()
    if (!r?.fin) continue
    try { await enviar(r); localStorage.removeItem(k) } catch { /* se reintenta la próxima vez */ }
  }
}

// En qué ejercicio iba y el descanso en curso. Va aparte del Registro porque no es dato
// del entrenamiento (no viaja al servidor): es dónde quedó la pantalla. Sin esto, una
// notificación o el celu bloqueado entre series hacían volver al ejercicio 1 y perder
// el contador del descanso.
export type EstadoPantalla = { paso: number; descansoFin: number | null; descansoTotal: number; descansoTipo: string }
const claveUi = (userId: number, sesionId: number) => `fit-entreno-ui:${userId}:${sesionId}`
export function leerPantalla(userId: number, sesionId: number): EstadoPantalla | null {
  try { const v = localStorage.getItem(claveUi(userId, sesionId)); return v ? JSON.parse(v) : null } catch { return null }
}
export function guardarPantalla(userId: number, sesionId: number, e: EstadoPantalla) {
  try { localStorage.setItem(claveUi(userId, sesionId), JSON.stringify(e)) } catch { /* sin espacio: no pasa nada */ }
}
export function borrarPantalla(userId: number, sesionId: number) {
  try { localStorage.removeItem(claveUi(userId, sesionId)) } catch { /* nada que limpiar */ }
}
