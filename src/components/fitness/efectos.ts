'use client'
// Efectos del lado del cliente fitness. Sin librerías: View Transitions, vibración
// y requestAnimationFrame, todo con salida silenciosa donde el navegador no llega.
import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'

export const sinMovimiento = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Un toque corto en el celu. iOS no vibra: no pasa nada. */
export function vibrar(patron: number | number[]) {
  try { navigator.vibrate?.(patron) } catch { /* sin vibración */ }
}

// Un solo AudioContext: el navegador lo deja sonar recién después de un toque del usuario,
// así que se crea en el primer `pitido` (que llega desde el botón de marcar serie).
let audio: AudioContext | null = null
/** Pitidos cortos con WebAudio (sin archivos). Cada número es la frecuencia de un pitido. */
export function pitido(frecuencias: number[], durMs = 160) {
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext
    if (!AC) return
    audio ??= new AC()
    if (audio.state === 'suspended') void audio.resume()
    frecuencias.forEach((f, i) => {
      const t = audio!.currentTime + i * (durMs + 90) / 1000
      const osc = audio!.createOscillator(), vol = audio!.createGain()
      osc.type = 'sine'; osc.frequency.value = f
      vol.gain.setValueAtTime(0.0001, t); vol.gain.exponentialRampToValueAtTime(0.35, t + 0.02); vol.gain.exponentialRampToValueAtTime(0.0001, t + durMs / 1000)
      osc.connect(vol).connect(audio!.destination); osc.start(t); osc.stop(t + durMs / 1000 + 0.02)
    })
  } catch { /* sin audio */ }
}

/** Cambia de pantalla con View Transition donde exista; si no, cambia y listo. */
export function transicion(cambio: () => void) {
  const d = document as any
  if (!d.startViewTransition || sinMovimiento()) { cambio(); return }
  d.startViewTransition(() => flushSync(cambio))
}

/** Cuenta de 0 al número en ~1 s, para que el resumen se "llene" al aparecer. */
export function useContador(objetivo: number, ms = 1100) {
  const [v, setV] = useState(0)
  useEffect(() => {
    if (sinMovimiento()) { setV(objetivo); return }
    let raf = 0
    const t0 = performance.now()
    const paso = (t: number) => {
      const p = Math.min(1, (t - t0) / ms)
      setV(objetivo * (1 - Math.pow(1 - p, 3)))
      if (p < 1) raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [objetivo, ms])
  return v
}

/** Brillo que sigue al dedo o al mouse sobre una tarjeta (variables --mx/--my en CSS). */
export function seguirPuntero(e: React.PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}
