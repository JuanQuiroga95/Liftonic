// ─── Utilidades de fecha local ─────────────────────────────────────────────
// 'YYYY-MM-DD' pasado a `new Date(str)` se interpreta como medianoche UTC, lo que
// corre la fecha un día para atrás en zonas detrás de UTC (Panamá UTC-5, Argentina
// UTC-3) — típicamente de tardecita en adelante. Y comparar ese Date (ancla UTC)
// contra un `new Date()` "ahora" (que ya cruzó medianoche UTC aunque localmente
// siga siendo el mismo día) hace que cálculos de "días transcurridos" salten de
// 0 a 1 según la hora del día, no según el calendario real del usuario.
//
// Todo el manejo de fechas de "hoy" y de diferencias en días debe pasar por estos
// helpers, que trabajan siempre con los componentes locales de fecha, nunca con
// timestamps UTC crudos.

/** Parsea 'YYYY-MM-DD' como fecha LOCAL (no UTC). */
export function parseLocalDate(str: string): Date {
  const [y, m, d] = str.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Formatea un Date a 'YYYY-MM-DD' usando sus componentes locales (no UTC). */
export function localDateStr(d: Date): string {
  const y = d.getFullYear()
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${mo}-${day}`
}

/** Fecha de HOY en el dispositivo del usuario, como 'YYYY-MM-DD'. */
export function todayLocal(): string {
  return localDateStr(new Date())
}

/** Desplaza un 'YYYY-MM-DD' n días (n puede ser negativo), devuelve 'YYYY-MM-DD'. */
export function addDays(dateStr: string, n: number): string {
  const d = parseLocalDate(dateStr)
  d.setDate(d.getDate() + n)
  return localDateStr(d)
}

/**
 * Días de calendario completos entre dos fechas 'YYYY-MM-DD' (inicio -> fin).
 * Ambas se anclan como medianoche LOCAL antes de restar, así que el resultado
 * no se contamina con la hora del día en la que se hace el cálculo — dos
 * lesiones cargadas el mismo día calendario siempre dan 0, sin importar si
 * una se cargó a la mañana y la otra de noche.
 */
export function diasEntreFechas(inicioStr: string, finStr: string): number {
  const a = parseLocalDate(inicioStr).getTime()
  const b = parseLocalDate(finStr).getTime()
  return Math.max(0, Math.round((b - a) / 86400000))
}

/**
 * Zona horaria IANA del dispositivo del usuario (ej. 'America/Panama'), vía la API
 * nativa de internacionalización de JS — sin geolocalización ni servicios externos.
 */
export function getLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return 'UTC'
  }
}
