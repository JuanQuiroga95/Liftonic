'use client'
import { useState } from 'react'
import { diasCalendario } from '@/lib/fitness/sesiones'
import { localDateStr, parseLocalDate, todayLocal } from '@/lib/localDate'

const SEMANA = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

// El profe toca los días en que va la rutina, en cualquier mes. Reemplaza al "repetir cada X días",
// que no servía para rutinas de lunes, miércoles y viernes.
export default function SelectorDias({ dias, onCambiar, titulo = 'Días de la rutina · tocá todos los que quieras', vacio = 'Elegí al menos un día.' }: { dias: string[]; onCambiar: (dias: string[]) => void; titulo?: string; vacio?: string }) {
  const [mes, setMes] = useState(dias[0] || todayLocal())
  const d = parseLocalDate(mes), numeroMes = d.getMonth()
  const cambiarMes = (delta: number) => setMes(localDateStr(new Date(d.getFullYear(), numeroMes + delta, 1)))
  const alternar = (dia: string) => onCambiar(dias.includes(dia) ? dias.filter(x => x !== dia) : [...dias, dia].sort())
  return <fieldset className="fit-dias">
    <legend>{titulo}</legend>
    <div className="fit-header"><button type="button" aria-label="Mes anterior" onClick={() => cambiarMes(-1)}>‹</button>
      <strong>{d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })}</strong>
      <button type="button" aria-label="Mes siguiente" onClick={() => cambiarMes(1)}>›</button></div>
    <div className="fit-dias-grilla">
      {SEMANA.map(s => <span key={s} aria-hidden>{s}</span>)}
      {diasCalendario(mes, 'mes').map(dia => { const f = parseLocalDate(dia), elegido = dias.includes(dia)
        return <button type="button" key={dia} aria-pressed={elegido} className={f.getMonth() !== numeroMes ? 'fit-dias-fuera' : undefined}
          aria-label={f.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => alternar(dia)}>{f.getDate()}</button> })}
    </div>
    <p className="fit-nota">{dias.length ? `${dias.length} día${dias.length > 1 ? 's' : ''}: ${dias.slice(0, 6).map(x => parseLocalDate(x).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric' })).join(', ')}${dias.length > 6 ? '…' : ''}` : vacio}
      {dias.length > 0 && <> <button type="button" onClick={() => onCambiar([])}>Borrar días</button></>}</p>
  </fieldset>
}
