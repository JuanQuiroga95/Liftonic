import { addDays } from '../localDate.ts'
import { adherencia } from './logros.ts'

// Gimnasios: un gimnasio agrupa profes y ve cómo va su gente. Solo números de actividad:
// nada de notas privadas, anamnesis ni nutrición, que son de la relación profe-cliente.
export const TABLAS_CON_PROFE = ['fit_clientes', 'fit_anamnesis', 'fit_ejercicios', 'fit_ejercicios_ocultos', 'fit_sesiones', 'fit_sesion_bloques',
  'fit_sesion_ejercicios', 'fit_series_plan', 'fit_series_real', 'fit_ejercicio_rpe', 'fit_plantillas', 'fit_evaluaciones',
  'fit_nutri_planes', 'fit_nutri_plantillas', 'fit_nutri_registros'] as const

export const FIT_GYM_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS fit_gimnasios (
    id SERIAL PRIMARY KEY, nombre VARCHAR(150) NOT NULL, vence_el DATE, activo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS fit_gym_admins (
    usuario_id INTEGER PRIMARY KEY REFERENCES usuarios(id), gym_id INTEGER NOT NULL REFERENCES fit_gimnasios(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_fit_profes_gym ON fit_profes(gym_id)`,
]

export const DIAS_SIN_ACTIVIDAD = 14
type Profe = { id: number; nombre: string; activo: boolean }
type Cliente = { id: number; nombre: string; profe_id: number; activo: boolean }
type Sesion = { cliente_id: number; fecha: string; estado: string }

export function resumenGym(profes: Profe[], clientes: Cliente[], sesiones: Sesion[], hoy: string) {
  const activos = clientes.filter(c => c.activo)
  const desde = addDays(hoy, -27), corte = addDays(hoy, -(DIAS_SIN_ACTIVIDAD - 1))
  const ventana = (s: Sesion) => s.fecha >= desde && s.fecha <= hoy && !(s.fecha === hoy && s.estado !== 'hecha')
  const deCliente = new Map<number, Sesion[]>()
  for (const s of sesiones) deCliente.set(s.cliente_id, [...(deCliente.get(s.cliente_id) || []), s])
  const filaCliente = (c: Cliente) => {
    const ss = deCliente.get(c.id) || []
    const ultima = ss.filter(s => s.estado === 'hecha' && s.fecha <= hoy).map(s => s.fecha).sort().at(-1) || null
    return { id: c.id, nombre: c.nombre, profe_id: c.profe_id, profe: profes.find(p => p.id === c.profe_id)?.nombre || '', adherencia: adherencia(ss, hoy), ultima, sin_actividad: !ultima || ultima < corte }
  }
  const filas = activos.map(filaCliente)
  const cuenta = (ids: Set<number>) => {
    const ss = sesiones.filter(s => ids.has(s.cliente_id) && ventana(s))
    const hechas = ss.filter(s => s.estado === 'hecha').length
    return { planificadas: ss.length, hechas, adherencia: ss.length ? Math.round(hechas / ss.length * 100) : null }
  }
  return {
    totales: { profes: profes.filter(p => p.activo).length, clientes: activos.length, ...cuenta(new Set(activos.map(c => c.id))), sin_actividad: filas.filter(f => f.sin_actividad).length },
    profes: profes.map(p => {
      const suyos = filas.filter(f => f.profe_id === p.id)
      return { id: p.id, nombre: p.nombre, activo: p.activo, clientes: suyos.length, ...cuenta(new Set(suyos.map(f => f.id))),
        ultima: suyos.map(f => f.ultima).filter(Boolean).sort().at(-1) || null, sin_actividad: suyos.filter(f => f.sin_actividad).length }
    }).sort((a, b) => b.clientes - a.clientes || a.nombre.localeCompare(b.nombre)),
    clientes: filas.sort((a, b) => Number(b.sin_actividad) - Number(a.sin_actividad) || a.nombre.localeCompare(b.nombre)),
  }
}

/** CSV con ";" (Excel en español lo abre en columnas) y comillas escapadas. */
export function aCsv(encabezados: string[], filas: (string | number | null)[][]): string {
  const celda = (v: string | number | null) => { const t = v === null ? '' : String(v); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }
  return [encabezados, ...filas].map(f => f.map(celda).join(';')).join('\n')
}
