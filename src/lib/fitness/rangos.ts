// ─── Rangos: de Bronce a Gran Maestro ────────────────────────────────────────
//
// Cada entreno suma experiencia (XP) y la XP sube de nivel. Los niveles se
// agrupan en ocho rangos, los de League of Legends de Bronce a Gran Maestro:
// cuatro niveles por rango (IV, III, II, I), y Gran Maestro abierto para
// arriba. Es individual: cada uno contra sí mismo, sin comparar clientes.
//
// La XP sale del historial y no se guarda: igual que las medallas, se
// recalcula y no hay nada que desincronizar. Lo que suma:
//   - cada sesión completa: 100
//   - cada serie registrada: 5
//   - cada récord: 50
//   - cada semana cumplida entera (la racha): 150
// Con tres sesiones por semana son unos 750 XP semanales: el primer entreno ya
// sube a Bronce III, Oro llega entre el primer y el segundo mes y Gran Maestro
// con unas 45 semanas de constancia.

export const XP = { sesion: 100, serie: 5, record: 50, semana: 150 } as const

export interface DefRango { clave: string; nombre: string; color: string; color2: string }

export const RANGOS: DefRango[] = [
  { clave: 'bronce', nombre: 'Bronce', color: '#c27a45', color2: '#7a4424' },
  { clave: 'plata', nombre: 'Plata', color: '#d5dce4', color2: '#7d8794' },
  { clave: 'oro', nombre: 'Oro', color: '#f5c451', color2: '#a8741c' },
  { clave: 'platino', nombre: 'Platino', color: '#4fd1c1', color2: '#1d7a71' },
  { clave: 'esmeralda', nombre: 'Esmeralda', color: '#34d399', color2: '#0f7a52' },
  { clave: 'diamante', nombre: 'Diamante', color: '#7cb3ff', color2: '#3657c9' },
  { clave: 'maestro', nombre: 'Maestro', color: '#c084fc', color2: '#6d28d9' },
  { clave: 'gran_maestro', nombre: 'Gran Maestro', color: '#ff5d6c', color2: '#9f1239' },
]
export const NIVELES_POR_RANGO = 4
const DIVISIONES = ['IV', 'III', 'II', 'I']

/** XP que hace falta para pasar del nivel n al n+1: cada nivel cuesta un poco más. */
export const costoNivel = (n: number) => 150 + 80 * (n - 1)

/** XP total acumulada para llegar al nivel n (el 1 arranca en 0). */
export function xpParaNivel(n: number): number {
  let t = 0
  for (let k = 1; k < n; k++) t += costoNivel(k)
  return t
}

export interface Rango {
  xp: number
  nivel: number
  rango: DefRango
  /** «Oro II», o «Gran Maestro» a secas. */
  titulo: string
  /** XP dentro del nivel actual y cuánto cuesta el nivel. */
  xpNivel: number
  costo: number
  /** 0 a 100, cuánto falta para el próximo nivel. */
  pct: number
  /** El rango que sigue, o null en Gran Maestro. */
  siguiente: DefRango | null
  /** Niveles que faltan para el rango siguiente. */
  nivelesAlSiguiente: number | null
}

export function rangoDe(xp: number): Rango {
  xp = Math.max(0, Math.floor(xp))
  let nivel = 1
  while (xp >= xpParaNivel(nivel + 1)) nivel++
  const i = Math.min(RANGOS.length - 1, Math.floor((nivel - 1) / NIVELES_POR_RANGO))
  const rango = RANGOS[i]
  const ultimo = i === RANGOS.length - 1
  const titulo = ultimo ? rango.nombre : `${rango.nombre} ${DIVISIONES[(nivel - 1) % NIVELES_POR_RANGO]}`
  const costo = costoNivel(nivel), xpNivel = xp - xpParaNivel(nivel)
  return {
    xp, nivel, rango, titulo, xpNivel, costo, pct: Math.min(100, Math.round(xpNivel / costo * 100)),
    siguiente: ultimo ? null : RANGOS[i + 1],
    nivelesAlSiguiente: ultimo ? null : (i + 1) * NIVELES_POR_RANGO + 1 - nivel,
  }
}

/** La XP de todo el historial. */
export function xpTotal(d: { sesionesHechas: number; series: number; records: number; semanasCumplidas: number }): number {
  return d.sesionesHechas * XP.sesion + d.series * XP.serie + d.records * XP.record + d.semanasCumplidas * XP.semana
}

/** La XP que dio una sesión recién terminada (sin la semana: esa se cuenta al cerrarla). */
export const xpSesion = (series: number, records: number) => XP.sesion + series * XP.serie + records * XP.record
