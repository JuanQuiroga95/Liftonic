'use client'
import { useId, useState } from 'react'
import { zonasDe, IMAGEN_CUERPO, type Zona } from '@/lib/fitness/bienestar'

// El cuerpo para marcar molestias (cliente) o ver el mapa de calor (profe).
//
// Es el mismo render anatómico del wellness de Deporte, con sus puntos ya
// calibrados: la imagen trae frente y espalda una al lado de la otra, y acá se
// muestra la mitad que corresponde. Lo marcado se pinta de ámbar a rojo según la
// intensidad, con un halo; lo fuerte (7+) late. Al cambiar de lado, el cuerpo gira.

export type Marcas = Record<string, number>           // id de zona → intensidad 1..10
export type Calor = Record<string, { calor: number; veces: number; maxima: number }>

/** Ámbar → naranja → rojo según t (0..1). */
export const colorCalor = (t: number) => `hsl(${Math.round(46 - 46 * Math.min(1, Math.max(0, t)))} 95% ${Math.round(58 - 8 * t)}%)`

export default function Bodychart({ vista, onVista, modo, marcas = {}, calor = {}, seleccion, onZona, alto = 420 }: {
  vista: 'frente' | 'espalda'; onVista: (v: 'frente' | 'espalda') => void; modo: 'marcar' | 'mapa'
  marcas?: Marcas; calor?: Calor; seleccion?: string | null; onZona?: (z: Zona) => void; alto?: number
}) {
  const uid = useId().replace(/:/g, '')
  const [encima, setEncima] = useState<string | null>(null)
  const zonas = zonasDe(vista)
  const nivel = (z: Zona): number | null => modo === 'marcar' ? (marcas[z.id] ? marcas[z.id] / 10 : null) : (calor[z.id] ? calor[z.id].calor : null)
  const cuantas = (v: string) => Object.keys(modo === 'marcar' ? marcas : calor).filter(k => k.startsWith(`${v}.`)).length
  const otra = vista === 'frente' ? 'espalda' : 'frente'
  const etiqueta = (z: Zona) => {
    const info = modo === 'mapa' && calor[z.id] ? ` · ${calor[z.id].veces} ${calor[z.id].veces === 1 ? 'vez' : 'veces'}, máx. ${calor[z.id].maxima}/10` : modo === 'marcar' && marcas[z.id] ? ` · ${marcas[z.id]}/10` : ''
    return `${z.label}${info}`
  }
  // La imagen tiene las dos vistas: frente en la mitad izquierda (x 0–512), espalda en la derecha.
  const x0 = vista === 'frente' ? 0 : 512
  const destacada = zonas.find(z => z.id === (encima || seleccion)) || null

  return (
    <div className="bc">
      <div className="bc-vistas" role="group" aria-label="Lado del cuerpo">
        {(['frente', 'espalda'] as const).map(v => (
          <button key={v} type="button" aria-pressed={vista === v} onClick={() => onVista(v)}>
            {v === 'frente' ? 'Frente' : 'Espalda'}
            {v === otra && cuantas(otra) > 0 && <span className="bc-badge">{cuantas(otra)}</span>}
          </button>
        ))}
      </div>
      <div key={vista} className="bc-giro bc-lienzo" style={{ height: alto, width: alto / 2 }}>
        <img src={IMAGEN_CUERPO} alt="" aria-hidden draggable={false} className="bc-foto" style={{ left: vista === 'frente' ? 0 : '-100%' }} />
        <svg viewBox={`${x0} 0 512 1024`} className="bc-svg" role="group" aria-label={`Cuerpo de ${vista}${cuantas(vista) ? `, ${cuantas(vista)} zonas marcadas` : ''}`}>
          <defs>
            <filter id={`bc-halo-${uid}`} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="10" /></filter>
          </defs>
          {/* Halos primero: quedan detrás de los puntos. */}
          {zonas.map(z => { const n = nivel(z); return n === null ? null : (
            <circle key={`h-${z.id}`} cx={z.forma.cx} cy={z.forma.cy} r={z.forma.r * 1.25} fill={colorCalor(n)} opacity={0.4 + n * 0.45}
              filter={`url(#bc-halo-${uid})`} className={n >= 0.7 ? 'bc-late' : undefined} pointerEvents="none" />
          ) })}
          {zonas.map(z => {
            const n = nivel(z), sel = seleccion === z.id
            return (
              <circle key={z.id} cx={z.forma.cx} cy={z.forma.cy} r={n === null ? z.forma.r * 0.72 : z.forma.r * 0.9}
                className={`bc-zona${onZona ? ' bc-tocable' : ''}${sel ? ' bc-sel' : ''}${n === null ? ' bc-libre' : ''}`}
                fill={n === null ? 'rgba(74,222,128,0.16)' : colorCalor(n)} fillOpacity={n === null ? 1 : 0.78}
                stroke={sel ? '#fff' : n === null ? 'rgba(74,222,128,0.5)' : 'rgba(255,255,255,.75)'} strokeWidth={sel ? 3 : 1.5}
                role={onZona ? 'button' : undefined} tabIndex={onZona ? 0 : undefined} aria-pressed={onZona ? n !== null : undefined}
                aria-label={etiqueta(z)}
                onMouseEnter={() => setEncima(z.id)} onMouseLeave={() => setEncima(null)}
                onClick={onZona ? () => onZona(z) : undefined}
                onKeyDown={onZona ? (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onZona(z) } } : undefined}>
                <title>{etiqueta(z)}</title>
              </circle>
            )
          })}
          {/* El nombre de la zona señalada, como en el wellness de Deporte. */}
          {destacada && (() => {
            const { cx, cy, r } = destacada.forma, w = 190, arriba = cy - r > 70
            const x = Math.min(x0 + 512 - w - 6, Math.max(x0 + 6, cx - w / 2)), y = arriba ? cy - r - 52 : cy + r + 12
            return <g pointerEvents="none">
              <rect x={x} y={y} width={w} height={36} rx={18} fill="rgba(10,10,10,.88)" stroke="rgba(255,255,255,.18)" />
              <text x={x + w / 2} y={y + 23} textAnchor="middle" fill="#fff" style={{ fontSize: 15, fontWeight: 800 }}>{destacada.label}{nivel(destacada) !== null && modo === 'marcar' ? ` · ${marcas[destacada.id]}/10` : ''}</text>
            </g>
          })()}
        </svg>
      </div>
      <p className="bc-pie">{vista === 'frente' ? 'De frente: tu derecha queda a la izquierda de la imagen.' : 'De espaldas: tu izquierda queda a la izquierda de la imagen.'}</p>
    </div>
  )
}
