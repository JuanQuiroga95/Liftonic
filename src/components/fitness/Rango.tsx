'use client'
import { useEffect, useId, useState } from 'react'
import { rangoDe, RANGOS, type DefRango } from '@/lib/fitness/rangos'
import { formatoKg } from '@/lib/fitness/entreno'

// ─── El rango del cliente: emblema, tarjeta y barras de la semana ────────────
// La cuenta está en src/lib/fit/rangos.ts. Acá solo se dibuja.

/**
 * El emblema de cada rango, en SVG para no depender de imágenes: un escudo con
 * chevrones que se van sumando, alas desde Platino y corona desde Maestro.
 */
export function EmblemaRango({ rango, size = 56 }: { rango: DefRango; size?: number }) {
  const id = useId().replace(/:/g, '')
  const i = RANGOS.findIndex(r => r.clave === rango.clave)
  const chevrones = 1 + Math.min(2, Math.floor(i / 2))
  return (
    <svg className="fx-emblema" width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={rango.color} /><stop offset="1" stopColor={rango.color2} /></linearGradient>
        <radialGradient id={`b${id}`} cx=".5" cy=".35" r=".6"><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      {i >= 3 && <g fill={`url(#g${id})`} opacity=".85">
        <path d="M10 22 L1 30 L9 33 L2 41 L13 40 Z" /><path d="M54 22 L63 30 L55 33 L62 41 L51 40 Z" />
      </g>}
      {i >= 6 && <path d="M22 9 L26 2 L32 8 L38 2 L42 9 Z" fill={rango.color} stroke={rango.color2} strokeWidth="1" />}
      <path d="M32 7 L52 16 V34 C52 46 43 54 32 59 C21 54 12 46 12 34 V16 Z" fill={`url(#g${id})`} stroke="rgba(255,255,255,.35)" strokeWidth="1.2" />
      <path d="M32 7 L52 16 V34 C52 46 43 54 32 59 C21 54 12 46 12 34 V16 Z" fill={`url(#b${id})`} />
      {Array.from({ length: chevrones }, (_, k) => (
        <path key={k} d={`M21 ${42 - k * 9} L32 ${33 - k * 9} L43 ${42 - k * 9}`} fill="none" stroke="#fff" strokeOpacity={.95 - k * .15} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  )
}

/** La tarjeta del rango: emblema, nivel, barra al próximo nivel y lo que sumó la última sesión. */
export function TarjetaRango({ xp, ganado }: { xp: number; ganado?: number }) {
  const r = rangoDe(xp)
  // La barra arranca donde estaba antes de la sesión y se llena hasta donde quedó.
  const antes = ganado ? rangoDe(Math.max(0, xp - ganado)) : r
  const [pct, setPct] = useState(antes.nivel === r.nivel ? antes.pct : 0)
  useEffect(() => { const t = setTimeout(() => setPct(r.pct), 350); return () => clearTimeout(t) }, [r.pct])
  const subio = ganado ? antes.nivel < r.nivel : false
  return (
    <article className="fx-rango" style={{ ['--r1' as any]: r.rango.color, ['--r2' as any]: r.rango.color2 }}>
      <div className="fx-rango-emblema"><EmblemaRango rango={r.rango} size={72} /><b>{r.nivel}</b></div>
      <div className="fx-rango-cuerpo">
        <div className="fx-rango-cab">
          <div><strong>{r.titulo}</strong><small>Nivel {r.nivel}</small></div>
          {ganado ? <span className="fx-xp">+{ganado} XP</span> : null}
        </div>
        <p className="fx-rango-texto">{subio ? `¡Subiste a nivel ${r.nivel}!` : r.siguiente ? `Siguiente: ${r.siguiente.nombre}${r.nivelesAlSiguiente ? ` · ${r.nivelesAlSiguiente} ${r.nivelesAlSiguiente === 1 ? 'nivel' : 'niveles'}` : ''}` : 'El rango más alto. A sostenerlo.'}</p>
        <div className="fx-rango-barra" role="progressbar" aria-valuenow={r.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Progreso al nivel ${r.nivel + 1}`}>
          <span style={{ width: `${pct}%` }} /><i style={{ left: `${pct}%` }} aria-hidden />
        </div>
        <small className="fx-rango-xp">{r.xpNivel.toLocaleString('es-AR')} / {r.costo.toLocaleString('es-AR')} XP</small>
      </div>
    </article>
  )
}

const DIAS = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM']

/** El volumen de cada día de la semana, en barras tipo cápsula. */
export function BarrasSemana({ porDia, total, cambio }: { porDia: number[]; total: number; cambio?: number | null }) {
  const max = Math.max(1, ...porDia)
  return (
    <section className="fx-semana">
      <div className="fx-semana-cab">
        <div><small>Volumen · esta semana</small><strong>{formatoKg(total)} <em>kg</em></strong></div>
        {cambio != null && <span className={cambio >= 0 ? 'fx-sube' : 'fx-baja'}>{cambio >= 0 ? '+' : ''}{cambio}%</span>}
      </div>
      <div className="fx-barras" role="img" aria-label={porDia.map((v, i) => `${DIAS[i]}: ${formatoKg(v)} kg`).join(', ')}>
        {porDia.map((v, i) => (
          <div key={i} className="fx-barra">
            <span style={{ height: v ? `${Math.max(14, v / max * 100)}%` : 4, ['--i' as any]: i }} data-vacia={!v || undefined} />
            <small>{DIAS[i]}</small>
          </div>
        ))}
      </div>
    </section>
  )
}
