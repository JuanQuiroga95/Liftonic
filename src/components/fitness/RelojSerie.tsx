'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export default function RelojSerie({ titulo, detalle, segundos, total, onCancelar, onAjustar, children }: {
  titulo: string; detalle: string; segundos: number; total: number; onCancelar: () => void; onAjustar?: (ms: number) => void; children?: ReactNode
}) {
  const [minimizado, setMinimizado] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const tiempo = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`
  useEffect(() => {
    const el = dialog.current
    if (!minimizado) el?.showModal()
    return () => el?.close()
  }, [minimizado])
  return createPortal(minimizado ? <button className="fx-reloj-flotante" onClick={() => setMinimizado(false)} aria-label={`Abrir ${titulo}: ${tiempo}`}><span>{titulo}</span><strong>{tiempo}</strong></button> :
    <dialog ref={dialog} className="fx-reloj-dialog" aria-labelledby="reloj-serie-titulo" onCancel={e => { e.preventDefault(); setMinimizado(true) }}>
      <header><h2 id="reloj-serie-titulo">{titulo}</h2><button autoFocus onClick={() => setMinimizado(true)} aria-label="Minimizar temporizador">&#8722;</button></header>
      <p className="fx-reloj-detalle">{detalle}</p>
      <strong className="fx-reloj-tiempo" role="timer" aria-live="off">{tiempo}</strong>
      <progress max={Math.max(1, total)} value={segundos} aria-label="Tiempo restante" />
      {children}
      <footer>{onAjustar && <button onClick={() => onAjustar(-10000)}>&#8722;10 s</button>}<button onClick={onCancelar}>{onAjustar ? 'Saltar descanso' : 'Cancelar serie'}</button>{onAjustar && <button onClick={() => onAjustar(10000)}>+10 s</button>}</footer>
    </dialog>, document.body)
}
