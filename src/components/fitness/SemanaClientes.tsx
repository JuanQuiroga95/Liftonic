'use client'
import { useEffect, useMemo, useState } from 'react'
import { addDays, todayLocal } from '@/lib/localDate'
import { lunesDe } from '@/lib/fitness/sesiones'
import { fitApi, mensajeError } from './api'
import type { Cliente } from './ClientesPanel'

// La semana de todos los clientes de un vistazo: una tarjeta por cliente con el
// microciclo de lunes a domingo, qué rutina va cada día y si la hizo. Sale de una
// sola consulta (las sesiones del profe en la semana), no de una por cliente.

type SesionSemana = { id: number; cliente_id: number; fecha: string; titulo: string; estado: 'planificada' | 'hecha' | 'salteada'; color: string | null }
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
// Una planificada de un día que ya pasó no es lo mismo que una por venir: quedó sin hacer.
const estadoDe = (s: SesionSemana, hoy: string) =>
  s.estado === 'hecha' ? { clase: 'hecha', icono: '✓', texto: 'Hecha' }
  : s.estado === 'salteada' ? { clase: 'salteada', icono: '✕', texto: 'Salteada' }
  : s.fecha < hoy ? { clase: 'pendiente', icono: '!', texto: 'Sin hacer' }
  : { clase: 'planificada', icono: '', texto: s.fecha === hoy ? 'Hoy' : 'Planificada' }
const rango = (lunes: string) => {
  const f = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })
  return `${f(lunes)} – ${f(addDays(lunes, 6))}`
}

export default function SemanaClientes({ clientes, onAbrir }: { clientes: Cliente[]; onAbrir: (c: Cliente, tab?: string) => void }) {
  const hoy = todayLocal()
  const [lunes, setLunes] = useState(() => lunesDe(hoy))
  const [sesiones, setSesiones] = useState<SesionSemana[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let vigente = true
    setSesiones(null); setError('')
    fitApi(`sesiones?desde=${lunes}&hasta=${addDays(lunes, 6)}`)
      .then(d => { if (vigente) setSesiones(d.sesiones || []) })
      .catch(e => { if (vigente) { setError(mensajeError(e)); setSesiones([]) } })
    return () => { vigente = false }
  }, [lunes])
  const dias = useMemo(() => DIAS.map((_, i) => addDays(lunes, i)), [lunes])
  const porCliente = useMemo(() => {
    const m = new Map<number, SesionSemana[]>()
    for (const s of sesiones || []) m.set(Number(s.cliente_id), [...(m.get(Number(s.cliente_id)) || []), s])
    return m
  }, [sesiones])
  const activos = clientes.filter(c => c.activo)

  return <section className="fx-semana-clientes" aria-labelledby="semana-clientes-titulo">
    <header className="fx-sc-cab">
      <div>
        <h2 id="semana-clientes-titulo">La semana de tus clientes</h2>
        <p>Cada tarjeta es un microciclo: qué rutina va cada día y cuál ya hizo. Tocá un cliente para abrir su ficha.</p>
      </div>
      <div className="fx-sc-nav" role="group" aria-label="Semana">
        <button type="button" aria-label="Semana anterior" onClick={() => setLunes(addDays(lunes, -7))}>‹</button>
        <span>{rango(lunes)}</span>
        <button type="button" aria-label="Semana siguiente" onClick={() => setLunes(addDays(lunes, 7))}>›</button>
        {lunes !== lunesDe(hoy) && <button type="button" className="fx-sc-hoy" onClick={() => setLunes(lunesDe(hoy))}>Hoy</button>}
      </div>
    </header>
    {error && <p role="alert" className="fit-error">{error}</p>}
    {!activos.length ? <p className="fit-nota">Todavía no tenés clientes activos.</p> : <ul className="fx-sc-grilla">
      {activos.map(c => {
        const suyas = porCliente.get(c.id) || []
        const hechas = suyas.filter(s => s.estado === 'hecha').length
        return <li key={c.id} className="fx-sc-tarjeta">
          <button type="button" className="fx-sc-quien" onClick={() => onAbrir(c)}>
            {c.foto_url ? <img className="fit-avatar" src={c.foto_url} alt="" /> : <span className="fit-avatar">{c.nombre.slice(0, 1)}</span>}
            <span><b>{c.nombre}</b><small>{sesiones === null ? 'Cargando…' : suyas.length ? `${hechas} de ${suyas.length} sesiones hechas` : 'Sin sesiones esta semana'}</small></span>
          </button>
          {/* La tira de la semana: color y estado de cada día. Los nombres van abajo, enteros:
              en siete columnas no entraban. */}
          <ol className="fx-sc-dias" aria-hidden>
            {dias.map((d, i) => {
              const delDia = suyas.filter(s => s.fecha === d)
              return <li key={d} className={`fx-sc-dia${d === hoy ? ' fx-sc-dia-hoy' : ''}`}>
                <small>{DIAS[i][0]}</small>
                {delDia.length ? delDia.map(s => { const e = estadoDe(s, hoy)
                  return <span key={s.id} className={`fx-sc-marca fx-sc-${e.clase}`} style={{ ['--c' as any]: s.color || '#ff7a1a' }}>{e.icono}</span> })
                  : <span className="fx-sc-libre" />}
              </li>
            })}
          </ol>
          {suyas.length > 0 && <ul className="fx-sc-lista" aria-label={`Rutinas de ${c.nombre} esta semana`}>
            {suyas.map(s => { const e = estadoDe(s, hoy), i = dias.indexOf(s.fecha)
              return <li key={s.id}><button type="button" className={`fx-sc-${e.clase}`} style={{ ['--c' as any]: s.color || '#ff7a1a' }} onClick={() => onAbrir(c, 'Calendario')}>
                <small>{DIAS[i] ?? ''}</small><span>{s.titulo}</span><em>{e.texto}</em>
              </button></li> })}
          </ul>}
        </li>
      })}
    </ul>}
  </section>
}
