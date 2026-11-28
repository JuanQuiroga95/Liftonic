'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ETIQUETA_BLOQUE, faseEn, fasesTimer, mmss, modoBloque, type FaseTimer } from '@/lib/fitness/bloques'
import type { BloquePlan } from '@/lib/fitness/sesiones'
import { pitido, vibrar } from './efectos'

// ─── El timer de los bloques por tiempo (HIIT, Tabata, circuito, EMOM, AMRAP) ──
//
// Lo que hace Timer Plus, pero adentro de la rutina: el cliente le da play y la
// app le cuenta la preparación, el trabajo y los descansos, con pitidos y
// vibración, sin tener que armar nada en otra app. El tiempo sale del reloj
// (Date.now) y no de sumar ticks, así que si el celu frena el setInterval en
// segundo plano, al volver está donde tiene que estar.

const TEXTO: Record<FaseTimer['fase'], string> = {
  preparacion: 'PREPARATE', trabajo: 'ENTRENAR', descanso: 'DESCANSAR', descanso_ciclo: 'DESCANSO ENTRE CICLOS',
}

export default function TimerBloque({ bloque, onCerrar }: { bloque: BloquePlan; onCerrar: () => void }) {
  const fases = useMemo(() => fasesTimer(bloque, bloque.ejercicios.map(e => e.nombre || `Ejercicio ${e.ejercicio_id}`)), [bloque])
  const total = useMemo(() => fases.reduce((s, f) => s + f.seg, 0), [fases])
  const rondas = Math.max(1, bloque.rondas || 1), ciclos = Math.max(1, bloque.ciclos || 1)
  const modo = modoBloque(bloque)
  // Segundos acumulados mientras estuvo en pausa + desde cuándo corre ahora.
  const [acumulado, setAcumulado] = useState(0)
  const [desde, setDesde] = useState<number | null>(null)
  const [ahora, setAhora] = useState(Date.now())
  const ultimoSeg = useRef<number | null>(null)

  useEffect(() => { if (desde === null) return; const t = setInterval(() => setAhora(Date.now()), 200); return () => clearInterval(t) }, [desde])
  // Pantalla encendida mientras corre: con el celu en el piso no hay quién la toque.
  useEffect(() => {
    if (desde === null) return
    let lock: any = null
    ;(navigator as any).wakeLock?.request('screen').then((l: any) => { lock = l }).catch(() => {})
    return () => { lock?.release?.().catch?.(() => {}) }
  }, [desde])

  const transcurrido = acumulado + (desde !== null ? (ahora - desde) / 1000 : 0)
  const pos = faseEn(fases, transcurrido)
  const terminado = pos === null
  const fase = pos ? fases[pos.i] : null
  const restante = pos ? Math.ceil(pos.restante) : 0
  const proxima = pos ? fases[pos.i + 1] : undefined

  // Pitidos: 3-2-1 al final de cada fase y uno largo al entrar en la siguiente.
  const ultimaFase = useRef(-1)
  useEffect(() => {
    if (desde === null) return
    if (terminado) { pitido([660, 880, 1100], 260); vibrar([300, 120, 300]); setDesde(null); setAcumulado(total); return }
    if (pos!.i !== ultimaFase.current) {
      const cambio = ultimaFase.current >= 0 && pos!.i > ultimaFase.current
      ultimaFase.current = pos!.i; ultimoSeg.current = restante
      if (cambio) { pitido([fase!.fase === 'trabajo' ? 1100 : 520], 380); vibrar(fase!.fase === 'trabajo' ? [200] : [80, 60, 80]) }
      return
    }
    if (ultimoSeg.current === restante) return
    ultimoSeg.current = restante
    if (restante <= 3 && restante >= 1) { pitido([880], 120); vibrar(40) }
  }, [pos?.i, restante, terminado, desde])

  function play() {
    pitido([]) // el navegador deja sonar solo después de un toque: este lo desbloquea
    if (terminado) { setAcumulado(0); ultimaFase.current = -1 }
    setAhora(Date.now()); setDesde(Date.now())
  }
  function pausa() { setAcumulado(transcurrido); setDesde(null) }
  function reiniciar() { setDesde(null); setAcumulado(0); ultimaFase.current = -1; ultimoSeg.current = null }

  const corriendo = desde !== null
  const colorFase = terminado ? 'fin' : fase?.fase || 'preparacion'
  const ejercicioActual = fase?.fase === 'trabajo' ? fase.ejercicio : undefined
  const siguiente = fase?.fase === 'trabajo' ? proxima?.fase === 'trabajo' ? proxima.ejercicio : fases[(pos?.i ?? 0) + 2]?.ejercicio : fase?.ejercicio

  return <div className={`fit-timer fit-timer-${colorFase}`} role="dialog" aria-modal="true" aria-label={`Timer de ${ETIQUETA_BLOQUE[bloque.tipo]}`}>
    <header className="fit-timer-top">
      <button onClick={onCerrar} aria-label="Cerrar el timer">✕</button>
      <div><small>{bloque.nombre || ETIQUETA_BLOQUE[bloque.tipo]}</small><strong>{mmss(Math.max(0, total - transcurrido))}</strong></div>
      <button onClick={reiniciar} aria-label="Reiniciar">↺</button>
    </header>
    <main className="fit-timer-centro" aria-live="polite">
      <p className="fit-timer-fase">{terminado ? '¡TERMINASTE!' : TEXTO[fase!.fase]}</p>
      <p className="fit-timer-reloj" role="timer">{terminado ? mmss(total) : mmss(restante)}</p>
      {ejercicioActual && <p className="fit-timer-ej">{ejercicioActual}</p>}
      {!terminado && siguiente && fase?.fase !== 'trabajo' && <p className="fit-timer-sigue">Sigue: <b>{siguiente}</b></p>}
      {!terminado && fase?.fase === 'trabajo' && siguiente && siguiente !== ejercicioActual && modo !== 'amrap' && <p className="fit-timer-sigue">Después: {siguiente}</p>}
    </main>
    <footer className="fit-timer-pie">
      {modo === 'amrap' ? <div className="fit-timer-cuenta" aria-hidden /> : <div className="fit-timer-cuenta"><b>{fase?.ronda ?? (terminado ? rondas : 1)}<small>/{rondas}</small></b><span>{modo === 'emom' ? 'INTERVALO' : 'RONDA'}</span></div>}
      <button className="fit-timer-play" onClick={corriendo ? pausa : play} aria-label={corriendo ? 'Pausar' : terminado ? 'Repetir' : 'Empezar'}>{corriendo ? '❚❚' : terminado ? '↻' : '▶'}</button>
      {modo === 'intervalos' && <div className="fit-timer-cuenta"><b>{fase?.ciclo ?? (terminado ? ciclos : 1)}<small>/{ciclos}</small></b><span>CICLO</span></div>}
      {modo !== 'intervalos' && <div className="fit-timer-cuenta" aria-hidden />}
    </footer>
  </div>
}
