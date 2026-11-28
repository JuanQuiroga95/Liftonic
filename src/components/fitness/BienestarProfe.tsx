'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ResponsiveContainer, ComposedChart, Area, Line, XAxis, YAxis, Tooltip, ReferenceArea, CartesianGrid } from 'recharts'
import { todayLocal, addDays, parseLocalDate } from '@/lib/localDate'
import { mapaDeCalor, nombreZona, semaforo, type RegistroDolor } from '@/lib/fitness/bienestar'
import { fitApi, mensajeError } from './api'
import Bodychart, { colorCalor } from './Bodychart'
import { AnilloReadiness } from './CheckinBienestar'

// La ficha de bienestar del cliente, para el profe: cómo viene llegando (readiness
// en el tiempo) y dónde le duele (mapa de calor). La línea de tiempo del cuerpo
// se puede reproducir: el profe ve cómo una molestia apareció, creció o se fue.

const corta = (f: string) => parseLocalDate(f).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })
const VENTANAS = [7, 14, 30] as const

export default function BienestarProfe({ clienteId }: { clienteId: number }) {
  const hoy = todayLocal()
  const [d, setD] = useState<any>(null)
  const [error, setError] = useState('')
  const [vista, setVista] = useState<'frente' | 'espalda'>('frente')
  const [ventana, setVentana] = useState<number>(14)
  const [hasta, setHasta] = useState(hoy)
  const [reproduciendo, setReproduciendo] = useState(false)
  const [componentes, setComponentes] = useState(false)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => { fitApi(`bienestar?cliente_id=${clienteId}&hoy=${hoy}`).then(setD).catch(e => setError(mensajeError(e))) }, [clienteId, hoy])
  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])

  const dolores: RegistroDolor[] = d?.dolores || []
  const primero = dolores[0]?.fecha || addDays(hoy, -30)
  const diasLinea = Math.max(1, Math.round((parseLocalDate(hoy).getTime() - parseLocalDate(primero).getTime()) / 86400000))
  const offset = Math.round((parseLocalDate(hoy).getTime() - parseLocalDate(hasta).getTime()) / 86400000)
  const calor = useMemo(() => mapaDeCalor(dolores, addDays(hasta, -ventana + 1), hasta), [dolores, hasta, ventana])
  const zonasVentana = Object.entries(calor).sort((a, b) => b[1].calor - a[1].calor)

  function parar() { if (timer.current) clearInterval(timer.current); timer.current = null; setReproduciendo(false) }
  function reproducir() {
    if (reproduciendo) { parar(); return }
    let f = primero
    setHasta(f); setReproduciendo(true)
    timer.current = setInterval(() => {
      f = addDays(f, 1)
      if (f > hoy) { parar(); setHasta(hoy); return }
      setHasta(f)
    }, Math.max(60, Math.min(220, 9000 / diasLinea)))
  }

  if (error) return <p role="alert" className="fit-error">{error}</p>
  if (!d) return <p>Cargando bienestar…</p>
  if (!d.disponible) return <section className="fit-card"><p className="fit-nota">El check-in de bienestar se activa cuando se ejecuten las migraciones de Fitness.</p></section>

  const checkins: any[] = d.checkins || []
  const ultimo = checkins.at(-1)
  const prom = (xs: any[]) => xs.length ? Math.round(xs.reduce((s, k) => s + k.puntaje, 0) / xs.length) : null
  const semana = prom(checkins.filter(k => k.fecha > addDays(hoy, -7)))
  const anterior = prom(checkins.filter(k => k.fecha <= addDays(hoy, -7) && k.fecha > addDays(hoy, -14)))
  const serie = checkins.map(k => ({ fecha: corta(k.fecha), puntaje: k.puntaje, sueno: k.sueno * 20, energia: k.energia * 20, estres: (6 - k.estres) * 20, animo: k.animo * 20 }))
  const LECTURA = { verde: 'Llega bien', amarillo: 'Llega con algo de desgaste', rojo: 'Llega cargado: conviene bajar la intensidad' } as const

  return (
    <div className="bp">
      <section className="fit-card bp-hoy">
        {ultimo ? <AnilloReadiness puntaje={ultimo.puntaje} /> : <div className="ck-anillo ck-vacio"><span>—</span></div>}
        <div>
          <p className="fit-eyebrow">{ultimo ? (ultimo.fecha === hoy ? 'Check-in de hoy' : `Último check-in · ${corta(ultimo.fecha)}`) : 'Sin check-ins todavía'}</p>
          <h2>{ultimo ? LECTURA[semaforo(ultimo.puntaje)] : 'Todavía no hizo su check-in'}</h2>
          {ultimo && <p className="bp-escalas">😴 Sueño {ultimo.sueno}/5 · ⚡ Energía {ultimo.energia}/5 · 🤯 Estrés {ultimo.estres}/5 · 🙂 Ánimo {ultimo.animo}/5{ultimo.nota ? ` · “${ultimo.nota}”` : ''}</p>}
          <div className="bp-kpis">
            <div><strong>{semana ?? '—'}</strong><span>Promedio 7 días</span></div>
            <div><strong className={semana !== null && anterior !== null ? (semana - anterior >= 0 ? 'fit-sube' : 'fit-baja') : ''}>{semana !== null && anterior !== null ? `${semana - anterior >= 0 ? '+' : ''}${semana - anterior}` : '—'}</strong><span>vs. semana anterior</span></div>
            <div><strong>{checkins.filter(k => k.fecha > addDays(hoy, -7)).length}/7</strong><span>Días con check-in</span></div>
          </div>
        </div>
      </section>

      {d.alertas?.length > 0 && (
        <section className="fit-card bp-alertas" aria-label="Alertas de dolor">
          {d.alertas.map((a: any) => (
            <div key={a.id} className="bp-alerta"><span className="ck-punto bp-late" style={{ background: colorCalor(a.maxima / 10) }} />
              <div><strong>{a.label}</strong><small>{a.motivo} · último {corta(a.ultima)}</small></div></div>
          ))}
        </section>
      )}

      <section className="fit-card">
        <div className="fit-header"><h3>Readiness en el tiempo</h3>
          <label className="fit-toggle"><input type="checkbox" checked={componentes} onChange={e => setComponentes(e.target.checked)} /> Ver sueño, energía, estrés y ánimo</label></div>
        {serie.length < 2 ? <p className="fit-nota">Con dos check-ins o más aparece la tendencia.</p> : (
          <div className="fit-chart" role="img" aria-label={`Readiness de los últimos ${serie.length} check-ins`}>
            <ResponsiveContainer width="100%" height={230}>
              <ComposedChart data={serie} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs><linearGradient id="bp-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff7a1a" stopOpacity={0.45} /><stop offset="1" stopColor="#ff7a1a" stopOpacity={0} /></linearGradient></defs>
                <ReferenceArea y1={0} y2={50} fill="#ef4444" fillOpacity={0.06} />
                <ReferenceArea y1={50} y2={75} fill="#f59e0b" fillOpacity={0.05} />
                <ReferenceArea y1={75} y2={100} fill="#22c55e" fillOpacity={0.06} />
                <CartesianGrid vertical={false} stroke="#2a2a2a" />
                <XAxis dataKey="fecha" stroke="#8a8a8a" fontSize={11} tickLine={false} axisLine={false} minTickGap={18} />
                <YAxis domain={[0, 100]} stroke="#8a8a8a" fontSize={11} tickLine={false} axisLine={false} width={40} />
                <Tooltip contentStyle={{ background: '#1b1b1b', border: '1px solid #2a2a2a', borderRadius: 10 }} formatter={(v: any, n: any) => [n === 'Readiness' ? v : `${Math.round(Number(v) / 20)}/5`, n]} />
                <Area dataKey="puntaje" name="Readiness" type="monotone" stroke="#ff7a1a" strokeWidth={2.5} fill="url(#bp-area)" dot={{ r: 3, fill: '#ff7a1a' }} />
                {componentes && <>
                  <Line dataKey="sueno" name="Sueño" stroke="#60a5fa" dot={false} strokeWidth={1.5} />
                  <Line dataKey="energia" name="Energía" stroke="#22c55e" dot={false} strokeWidth={1.5} />
                  <Line dataKey="estres" name="Estrés (invertido)" stroke="#e879f9" dot={false} strokeWidth={1.5} />
                  <Line dataKey="animo" name="Ánimo" stroke="#fbbf24" dot={false} strokeWidth={1.5} />
                </>}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <section className="fit-card bp-mapa">
        <div className="fit-header"><h3>Mapa de molestias</h3>
          <div className="bp-ventanas" role="group" aria-label="Ventana de días">{VENTANAS.map(v => <button key={v} type="button" aria-pressed={ventana === v} onClick={() => setVentana(v)}>{v} días</button>)}</div></div>
        {!dolores.length ? <p className="fit-nota">No marcó molestias en los últimos 4 meses.</p> : (
          <div className="bp-mapa-cuerpo">
            <Bodychart vista={vista} onVista={setVista} modo="mapa" calor={calor} alto={360} />
            <div className="bp-mapa-lado">
              <div className="bp-linea">
                <button type="button" className="bp-play" onClick={reproducir} aria-label={reproduciendo ? 'Pausar' : 'Reproducir la evolución'}>{reproduciendo ? '❚❚' : '▶'}</button>
                <input type="range" min={0} max={diasLinea} value={diasLinea - offset} aria-label="Fecha del mapa"
                  onChange={e => { parar(); setHasta(addDays(primero, Number(e.target.value))) }} />
                <span className="mono">{corta(addDays(hasta, -ventana + 1))} – {corta(hasta)}</span>
              </div>
              {zonasVentana.length ? (
                <ul className="bp-zonas">{zonasVentana.map(([id, z]) => {
                  const [v, zona, lado] = id.split('.')
                  return <li key={id}><span className="ck-punto" style={{ background: colorCalor(z.calor) }} />
                    <span>{nombreZona(zona, v as any, (lado || null) as any)}{v === 'espalda' ? ' · espalda' : ''}</span>
                    <small>{z.veces} {z.veces === 1 ? 'vez' : 'veces'} · máx. {z.maxima}/10</small></li>
                })}</ul>
              ) : <p className="fit-nota">Sin molestias en esos días.</p>}
              <div className="bp-escala" aria-hidden><span>Leve</span><i /><span>Fuerte</span></div>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
