'use client'
import { useEffect, useState } from 'react'
import { todayLocal } from '@/lib/localDate'
import { xpSesion } from '@/lib/fitness/rangos'
import { useContador } from './efectos'
import { fitApi } from './api'
import { TarjetaRango } from './Rango'
import type { Logros } from './entrenoLocal'

// ─── Sesión completada ───────────────────────────────────────────────────────
// Resumen de progreso, esfuerzo y logros de la sesión.

function Anillo({ pct }: { pct: number }) {
  const r = 22, c = 2 * Math.PI * r
  return <svg className="fx-fin-anillo" viewBox="0 0 52 52" width={52} height={52} aria-hidden>
    <circle cx={26} cy={26} r={r} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth={4} />
    <circle cx={26} cy={26} r={r} fill="none" stroke="#ff5a1f" strokeWidth={4} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform="rotate(-90 26 26)" />
    <path d="M18 26.5l5 5 11-11" fill="none" stroke="#ff5a1f" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

export default function FinSesion({ hechas, total, rpe, minutos, logros, onSalir }: {
  hechas: number; total: number; rpe?: number; minutos?: number; logros: Logros; onSalir: () => void
}) {
  const pct = total ? Math.round(hechas / total * 100) : 100
  const ganado = xpSesion(hechas, logros?.records.length || 0)
  const [xp, setXp] = useState<number | null>(null)
  useEffect(() => { fitApi(`progreso?hoy=${todayLocal()}`).then(p => { if (typeof p?.xp === 'number') setXp(p.xp) }).catch(() => {}) }, [])
  const vp = useContador(pct, 900)

  return <section className="fx-fin" aria-live="polite">
    <header className="fx-fin-top"><span aria-hidden>✓</span><h2 className="fx-display">Sesión completada</h2></header>

    <div className="fx-fin-progreso">
      <div className="fx-fin-fila">
        <Anillo pct={pct} />
        <div><small>PROGRESO</small><strong className="fx-display">{Math.round(vp)}%</strong></div>
        {minutos ? <span className="fx-fin-tiempo">⏱ {minutos} min</span> : null}
      </div>
      <p className="fx-fin-series">{hechas}/{total} series completadas</p>
      <div className="fx-fin-barra"><span style={{ width: `${pct}%` }} /></div>
    </div>

    {xp !== null && <TarjetaRango xp={xp} ganado={ganado} />}

    {rpe ? <div className="fx-fin-dato fx-fin-chico"><small>💥 ESFUERZO</small><strong className="fx-display">RPE {rpe}</strong></div> : null}

    {(logros?.records.length || logros?.medallas.length) ? <ul className="fx-fin-logros">
      {logros!.records.map((r, i) => <li key={r} style={{ ['--i' as any]: i }}>🏆 {r}</li>)}
      {logros!.medallas.map((m, i) => <li key={m} style={{ ['--i' as any]: i + logros!.records.length }}>🥇 Nueva medalla: {m}</li>)}
    </ul> : null}

    <p className="fit-nota">Tu profe ya lo ve en su calendario.</p>
    <button className="fx-boton fx-boton-lleno" onClick={onSalir}>Volver</button>
  </section>
}
