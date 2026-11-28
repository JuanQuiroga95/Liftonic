'use client'
import { useEffect, useRef, useState } from 'react'

/** Alterna las dos posiciones sin generar ni descargar GIFs. */
export default function FotoMovimiento({ fotos, nombre }: { fotos: string[]; nombre: string }) {
  const [pausa, setPausa] = useState(false)
  const [visible, setVisible] = useState(false)
  const [cargadas, setCargadas] = useState<Record<string, boolean>>({})
  const [fallidas, setFallidas] = useState<Record<string, boolean>>({})
  const contenedor = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = contenedor.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const obs = new IntersectionObserver(([e]) => setVisible(e.isIntersecting))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  const disponibles = fotos.slice(0, 2).filter(f => !fallidas[f])
  const animar = disponibles.length === 2 && disponibles.every(f => cargadas[f])
  return <div ref={contenedor} className="fit-foto-movimiento">
    <div className={`fit-foto-cuadros${animar ? ' fit-foto-animada' : ''}`}>
      {disponibles.length ? disponibles.map((src, i) => <img key={src} src={src}
        alt={`${nombre}: posición ${fotos.indexOf(src) + 1}`} loading="lazy" decoding="async" width={360} height={240}
        className={i === 1 ? 'fit-foto-segunda' : ''}
        style={{ animationPlayState: pausa || !visible ? 'paused' : 'running' }}
        onLoad={() => setCargadas(v => ({ ...v, [src]: true }))}
        onError={() => setFallidas(v => ({ ...v, [src]: true }))} />)
        : <span className="fit-gif-sin">No se pudieron cargar las fotos</span>}
    </div>
    {animar && <button type="button" className="fit-foto-pausa" aria-pressed={pausa} onClick={() => setPausa(v => !v)}
      aria-label={`${pausa ? 'Reproducir' : 'Pausar'} animación de ${nombre}`}>{pausa ? '▶ Reproducir' : 'Ⅱ Pausar'}</button>}
  </div>
}
