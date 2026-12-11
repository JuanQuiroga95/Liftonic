'use client'
import { useId, useState } from 'react'
import { rangoDe, XP } from '@/lib/fitness/rangos'
import { IMAGEN_CUERPO } from '@/lib/fitness/bienestar'
import { ESTADOS, ZONAS, REGIONES, estadoMusculo, grupoDeZona, UMBRALES, type Estado, type Zona, type VolumenMusculo, type Vista } from '@/lib/fitness/mapaMuscular'

// El cuerpo con la carga de la rutina, músculo por músculo.
//
// El render anatómico es el del wellness; cada músculo se tiñe con su estado
// (mix-blend-mode: color conserva las luces y la textura del render). Tocar un
// músculo lo elige: el constructor lo usa para filtrar la biblioteca. El color
// nunca informa solo: cada músculo dice sus series al pasar por encima, y abajo
// va la lista con los números.

const VISTAS: { vista: Vista; x0: number; titulo: string }[] = [
  { vista: 'frente', x0: 0, titulo: 'Vista frontal' },
  { vista: 'espalda', x0: 512, titulo: 'Vista posterior' },
]
// El cuerpo ocupa de y≈20 a y≈1000; se recorta el aire de arriba y de abajo.
const Y0 = 14, ALTO = 990

export default function MapaMuscular({ volumen, escala = 'sesion', seleccion, onMusculo, rangos = false }: {
  volumen: Map<string, VolumenMusculo>; escala?: keyof typeof UMBRALES
  rangos?: boolean; seleccion?: string | null; onMusculo?: (m: Zona) => void
}) {
  const uid = useId().replace(/:/g, '')
  const [encima, setEncima] = useState<{ zona: Zona; nombre: string } | null>(null)
  const estado = (m: string): Estado | null => estadoMusculo(volumen.get(m)?.series ?? 0, escala)
  const detalle = (m: string, nombre = m) => {
    const v = volumen.get(m), e = estado(m)
    if (rangos) return v?.series ? `${nombre} · ${rangoDe(v.series * XP.serie).titulo} · ${v.series} series` : `${nombre} · Sin series registradas`
    const sec = v?.secundarias ? ` · ${v.secundarias} como secundario` : ''
    return e ? `${nombre}: ${v!.series} ${v!.series === 1 ? 'serie' : 'series'} · ${ESTADOS[e].etiqueta}${sec}` : `${nombre}: sin trabajo directo${sec}`
  }
  const trabajados = ZONAS.filter(m => volumen.get(m)?.series || volumen.get(m)?.secundarias)
  const u = UMBRALES[escala]

  return <div className="mm">
    <div className="mm-cuerpos">
      {VISTAS.map(({ vista, x0, titulo }) => <figure key={vista} className="mm-vista">
        <svg viewBox={`${x0} ${Y0} 512 ${ALTO}`} role="group" aria-label={titulo}>
          <defs><filter id={`mm-borde-${uid}`} x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="3" /></filter></defs>
          <image href={IMAGEN_CUERPO} x={0} y={0} width={1024} height={1024} preserveAspectRatio="none" />
          {REGIONES.filter(r => r.vista === vista).map((r, i) => {
            const e = estado(r.musculo), sel = seleccion === r.musculo || (seleccion === 'Espalda' && grupoDeZona(r.musculo) === 'Espalda'), luz = encima?.zona === r.musculo, nombre = r.nombre ?? r.musculo
            const color = rangos ? rangoDe((volumen.get(r.musculo)?.series || 0) * XP.serie).rango.color : e && ESTADOS[e].color
            return <g key={i}>
              {e && <>
                <path d={r.d} fill={color || 'transparent'} opacity={0.92} filter={`url(#mm-borde-${uid})`} style={{ mixBlendMode: 'color' }} pointerEvents="none" />
                <path d={r.d} fill={color || 'transparent'} opacity={0.2} filter={`url(#mm-borde-${uid})`} pointerEvents="none" />
              </>}
              <path d={r.d} className={`mm-zona${onMusculo ? ' mm-tocable' : ''}`}
                fill={luz || sel ? 'rgba(255,255,255,.14)' : 'transparent'}
                stroke={sel ? '#fff' : luz ? 'rgba(255,255,255,.6)' : 'none'} strokeWidth={sel ? 3 : 2}
                role={onMusculo ? 'button' : undefined} tabIndex={onMusculo ? 0 : undefined} aria-label={detalle(r.musculo, nombre)} aria-pressed={onMusculo ? sel : undefined}
                onMouseEnter={() => setEncima({ zona: r.musculo, nombre })} onMouseLeave={() => setEncima(null)}
                onFocus={() => setEncima({ zona: r.musculo, nombre })} onBlur={() => setEncima(null)}
                onClick={onMusculo ? () => onMusculo(r.musculo) : undefined}
                onKeyDown={onMusculo ? ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onMusculo(r.musculo) } } : undefined}>
                <title>{detalle(r.musculo, nombre)}</title>
              </path>
            </g>
          })}
        </svg>
        <figcaption>{titulo}</figcaption>
      </figure>)}
      {encima && <p className="mm-flotante" role="status">{detalle(encima.zona, encima.nombre)}</p>}
    </div>

    {!rangos && <ul className="mm-leyenda" aria-label="Referencias">
      <li><i style={{ background: ESTADOS.optimo.color }} />Óptimo · {u.minimo}–{u.maximo} series</li>
      <li><i style={{ background: ESTADOS.insuficiente.color }} />Insuficiente · menos de {u.minimo}</li>
      <li><i style={{ background: ESTADOS.excesivo.color }} />Excesivo · más de {u.maximo}</li>
      <li><i className="mm-vacio" />Sin trabajo planificado</li>
    </ul>}

    {trabajados.length > 0 && <ul className="mm-lista">
      {trabajados.map(m => {
        const v = volumen.get(m)!, e = estado(m)
        return <li key={m}>
          <button type="button" aria-pressed={seleccion === m} disabled={!onMusculo} onClick={() => onMusculo?.(m)} title={v.ejercicios.join(' · ') || undefined}>
            <i style={{ background: rangos ? rangoDe(v.series * XP.serie).rango.color : e ? ESTADOS[e].color : 'transparent' }} className={e ? undefined : 'mm-vacio'} />
            <span>{m}</span>
            <b>{rangos ? rangoDe(v.series * XP.serie).titulo : v.series || '—'}</b>
            {v.secundarias > 0 && <small>+{v.secundarias} sec.</small>}
          </button>
        </li>
      })}
    </ul>}
  </div>
}
