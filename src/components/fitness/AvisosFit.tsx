'use client'
import { useEffect, useState } from 'react'
import { TIMEZONE_OPTIONS } from '@/lib/timezones'
import type { PrefsFit } from '@/lib/fitness/avisos'
import { PushToggle } from '@/components/fitness/PushNotifications'
import { fitApi, mensajeError } from './api'

const HORAS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
type Prefs = PrefsFit & { timezone: string }

export default function AvisosFit({ rol }: { rol: 'profe_fit' | 'cliente_fit' }) {
  const [p, setP] = useState<Prefs | null>(null)
  const [estado, setEstado] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { fitApi('notificaciones').then(d => setP(d.prefs)).catch(e => setError(mensajeError(e))) }, [])
  async function guardar(nuevo: Prefs) {
    setP(nuevo); setEstado('Guardando…'); setError('')
    try {
      const { timezone, push, recordatorio, hora_recordatorio, rescate, hora_rescate, logros, cambios, resumen, hora_resumen } = nuevo
      await fitApi('notificaciones', 'PUT', { timezone, push, recordatorio, hora_recordatorio, rescate, hora_rescate, logros, cambios, resumen, hora_resumen })
      setEstado('✓ Guardado')
    } catch (e) { setError(mensajeError(e)); setEstado('') }
  }
  if (error && !p) return <p role="alert" className="fit-error">{error}</p>
  if (!p) return <p>Cargando avisos…</p>
  const check = (k: keyof PrefsFit, texto: string) => <label className="fit-toggle"><input type="checkbox" checked={!!p[k]} onChange={e => guardar({ ...p, [k]: e.target.checked })} /> {texto}</label>
  const hora = (k: 'hora_recordatorio' | 'hora_rescate' | 'hora_resumen', texto: string, activo: boolean) =>
    <label>{texto}<select disabled={!activo} value={p[k]} onChange={e => guardar({ ...p, [k]: e.target.value })}>{HORAS.map(h => <option key={h}>{h}</option>)}</select></label>
  return <section className="fit-card fit-form"><h2>Notificaciones</h2>
    <PushToggle />
    <label>Zona horaria<select value={p.timezone} onChange={e => guardar({ ...p, timezone: e.target.value })}>{TIMEZONE_OPTIONS.map(o => <option key={o.tz} value={o.tz}>{o.flag} {o.label} ({o.utc})</option>)}</select></label>
    {check('push', rol === 'cliente_fit' ? 'Recibir avisos de entrenamiento y vencimiento del plan' : 'Avisarme cuando un cliente termina una sesión')}
    {rol === 'cliente_fit' && p.push && <>
      <div className="fit-filters">{check('recordatorio', 'Recordatorio el día que entreno')}{hora('hora_recordatorio', 'Hora', p.recordatorio)}</div>
      <div className="fit-filters">{check('rescate', '"Todavía estás a tiempo" si no registré')}{hora('hora_rescate', 'Hora', p.rescate)}</div>
      <div className="fit-filters">{check('resumen', 'Resumen de la semana los domingos')}{hora('hora_resumen', 'Hora', p.resumen)}</div>
      {check('cambios', 'Cuando mi profe me carga o cambia la rutina')}
      {check('logros', 'Récords y medallas')}
    </>}
    <p role="status">{estado}</p>{error && <p role="alert" className="fit-error">{error}</p>}
  </section>
}
