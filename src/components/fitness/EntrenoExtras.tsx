'use client'
// ─── Herramientas del entrenamiento ─────────────────────────────────────────
// Calculadora de discos, series de aproximación, "máquina ocupada" y notas del
// alumno. Usan las piezas visuales del modo entreno (fx-modal, fx-pildora,
// fx-nota-profe) para que se vean como parte de la misma pantalla.

import { useEffect, useState } from 'react'
import { BARRA_DEFECTO, DISCOS_DEFECTO, discosPorLado, rampaCalentamiento } from '@/lib/fitness/seriesExtra'
import { formatoKg } from '@/lib/fitness/entreno'
import { fitApi, mensajeError } from './api'
import { MiniaturaEjercicio } from './SesionVista'
import { vibrar } from './efectos'

// ─── Preferencias guardadas en el celu ──────────────────────────────────────

type ConfigDiscos = { barra: number; discos: number[] }
const claveDiscos = (u: number) => `fit-discos:${u}`
export function leerConfigDiscos(userId: number): ConfigDiscos {
  try {
    const c = JSON.parse(localStorage.getItem(claveDiscos(userId)) || 'null')
    if (c && typeof c.barra === 'number' && Array.isArray(c.discos)) return c
  } catch { /* sin almacenamiento */ }
  return { barra: BARRA_DEFECTO, discos: DISCOS_DEFECTO }
}
function guardarConfigDiscos(userId: number, c: ConfigDiscos) {
  try { localStorage.setItem(claveDiscos(userId), JSON.stringify(c)) } catch { /* sin espacio */ }
}

/** Por ejercicio: si carga el peso de una mancuerna y si registra cada lado por separado. */
export type PrefEjercicio = { mancuerna?: boolean; lados?: boolean }
const clavePref = (u: number, e: number) => `fit-pref-ej:${u}:${e}`
export function leerPref(userId: number, ejercicioId: number): PrefEjercicio {
  try { return JSON.parse(localStorage.getItem(clavePref(userId, ejercicioId)) || '{}') || {} } catch { return {} }
}
export function guardarPref(userId: number, ejercicioId: number, p: PrefEjercicio) {
  try { localStorage.setItem(clavePref(userId, ejercicioId), JSON.stringify(p)) } catch { /* sin espacio */ }
}

function useEscape(onCerrar: () => void) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onCerrar])
}

// ─── Calculadora de discos ──────────────────────────────────────────────────

// Los discos van con todos sus decimales: 1,25 no es 1,3.
const kgDisco = (kg: number) => String(Math.round(kg * 100) / 100).replace('.', ',')
const COLOR_DISCO: Record<string, string> = { '25': '#dc2626', '20': '#2563eb', '15': '#eab308', '10': '#16a34a', '5': '#e5e5e5', '2.5': '#737373', '1.25': '#a3a3a3' }

export function CalculadoraDiscos({ userId, kgInicial, onCerrar }: { userId: number; kgInicial: number; onCerrar: () => void }) {
  const [config, setConfig] = useState<ConfigDiscos>(() => leerConfigDiscos(userId))
  const [objetivo, setObjetivo] = useState(kgInicial > 0 ? String(kgInicial) : '')
  useEffect(() => guardarConfigDiscos(userId, config), [userId, config])
  useEscape(onCerrar)
  const kg = Number(objetivo.replace(',', '.'))
  const r = kg > 0 ? discosPorLado(kg, config.barra, config.discos) : null
  const alternar = (d: number) => setConfig(c => ({ ...c, discos: c.discos.includes(d) ? c.discos.filter(x => x !== d) : [...c.discos, d].sort((a, b) => b - a) }))
  return <div className="fx-modal" role="dialog" aria-modal="true" aria-labelledby="discos-titulo" onClick={e => { if (e.target === e.currentTarget) onCerrar() }}>
    <div className="fx-modal-caja fx-modal-chica">
      <div className="fx-modal-cab"><h3 id="discos-titulo">Calculadora de discos</h3><button className="fx-icono-boton" onClick={onCerrar} aria-label="Cerrar">✕</button></div>
      <div className="fx-modal-simple">
        <div className="fx-discos-campos">
          <label>Peso total (kg)<input type="text" inputMode="decimal" value={objetivo} onChange={e => setObjetivo(e.target.value)} autoFocus /></label>
          <label>Barra<select value={config.barra} onChange={e => setConfig(c => ({ ...c, barra: Number(e.target.value) }))}>
            {[20, 15, 10, 7, 0].map(b => <option key={b} value={b}>{b ? `${b} kg` : 'Sin barra'}</option>)}
          </select></label>
        </div>
        {r && <>
          <div className="fx-barra-virtual" aria-hidden>
            <span className="fx-barra-eje" />
            {r.porLado.map((d, i) => <i key={i} style={{ background: COLOR_DISCO[String(d)] ?? '#a3a3a3', height: `${40 + Math.min(d, 25) * 2.4}px` }} />)}
          </div>
          <p className="fx-discos-resultado" aria-live="polite">{r.porLado.length ? <>Por lado: <strong>{r.porLado.map(kgDisco).join(' + ')}</strong></> : 'Solo la barra'}</p>
          {!r.exacto && <p className="fx-aviso-pendientes">Con tus discos no se llega justo: lo más cerca es {kgDisco(r.total)} kg.</p>}
        </>}
        <fieldset className="fx-discos-disponibles"><legend>Discos que hay en tu gimnasio</legend>
          {DISCOS_DEFECTO.map(d => <button key={d} type="button" className="fx-pildora" aria-pressed={config.discos.includes(d)} onClick={() => alternar(d)}>{kgDisco(d)}</button>)}
        </fieldset>
      </div>
    </div>
  </div>
}

// ─── Series de aproximación ─────────────────────────────────────────────────

export function Aproximacion({ kg, barra }: { kg: number; barra: number }) {
  const rampa = rampaCalentamiento(kg, barra || BARRA_DEFECTO)
  if (!rampa.length) return null
  return <details className="fx-aproximacion">
    <summary>Aproximación sugerida para llegar a {formatoKg(kg)} kg</summary>
    <ol>{rampa.map((p, i) => <li key={i}><strong>{formatoKg(p.kg)} kg</strong> × {p.reps}</li>)}</ol>
    <p>Descansá poco entre estas series: son para preparar el cuerpo, no para cansarlo. No se registran.</p>
  </details>
}

// ─── Máquina ocupada ────────────────────────────────────────────────────────

type Alternativa = { id: number; nombre: string; equipamiento: string | null; grupo: string | null; video_url: string | null; video_tipo: string | null; mismo_patron: boolean }

export function CambiarEjercicio({ sesionEjercicioId, actual, onCambiado, onCerrar }: { sesionEjercicioId: number; actual: string; onCambiado: () => void; onCerrar: () => void }) {
  const [lista, setLista] = useState<Alternativa[] | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  useEscape(onCerrar)
  useEffect(() => {
    let vigente = true
    fitApi<{ alternativas: Alternativa[] }>(`entreno/alternativas?sesion_ejercicio_id=${sesionEjercicioId}`)
      .then(d => { if (vigente) setLista(d.alternativas) })
      .catch(e => { if (vigente) { setError(navigator.onLine ? mensajeError(e) : 'Para cambiar el ejercicio hace falta conexión.'); setLista([]) } })
    return () => { vigente = false }
  }, [sesionEjercicioId])
  async function elegir(a: Alternativa) {
    setOcupado(true); setError('')
    try { await fitApi('entreno/reemplazo', 'POST', { sesion_ejercicio_id: sesionEjercicioId, ejercicio_id: a.id }); vibrar(20); onCambiado() }
    catch (e) { setError(navigator.onLine ? mensajeError(e) : 'Para cambiar el ejercicio hace falta conexión.') }
    finally { setOcupado(false) }
  }
  return <div className="fx-modal" role="dialog" aria-modal="true" aria-labelledby="cambiar-titulo" onClick={e => { if (e.target === e.currentTarget) onCerrar() }}>
    <div className="fx-modal-caja fx-modal-chica">
      <div className="fx-modal-cab"><h3 id="cambiar-titulo">¿Máquina ocupada?</h3><button className="fx-icono-boton" onClick={onCerrar} aria-label="Cerrar">✕</button></div>
      <div className="fx-modal-simple">
        <p className="fx-objetivo">Elegí otro ejercicio para hacer en lugar de <strong>{actual}</strong>. El cambio es solo por hoy y tu profe lo va a ver.</p>
        {error && <p role="alert" className="fit-error">{error}</p>}
        {!lista && <p className="fx-objetivo">Buscando alternativas…</p>}
        {lista && !lista.length && !error && <p className="fx-objetivo">No hay alternativas parecidas en la biblioteca. Consultalo con tu profe por el chat.</p>}
        <ul className="fx-alternativas">{(lista ?? []).map(a => <li key={a.id}>
          <button type="button" className="fx-ejercicio-elegir" disabled={ocupado} onClick={() => elegir(a)}>
            <MiniaturaEjercicio url={a.video_url} tipo={a.video_tipo} nombre={a.nombre} />
            <span><b>{a.nombre}</b><small>{[a.mismo_patron ? 'Mismo movimiento' : 'Mismo grupo muscular', a.equipamiento].filter(Boolean).join(' · ')}</small></span>
          </button>
        </li>)}</ul>
      </div>
    </div>
  </div>
}

// ─── Notas del alumno ───────────────────────────────────────────────────────
// Arriba de la tabla: lo que anotó la vez pasada y la nota fija (lo que sirve antes de
// empezar). Abajo: la nota de hoy. Así la tabla de series sigue siendo lo primero.

export function NotasArriba({ fija, previa, onFija }: { fija: string; previa?: { texto: string; fecha: string } | null; onFija: (t: string) => void }) {
  const [editando, setEditando] = useState(false)
  const fecha = previa ? previa.fecha.split('-').reverse().slice(0, 2).join('/') : ''
  return <div className="fx-notas">
    {previa && <p className="fx-nota-previa">🕘 La vez pasada ({fecha}) anotaste: “{previa.texto}”</p>}
    {fija && !editando
      ? <p className="fx-nota-fija"><span>📌 {fija}</span><button type="button" className="fx-contar" onClick={() => setEditando(true)}>Editar</button></p>
      : editando || fija
        ? <label className="fx-nota-campo">📌 Nota fija de este ejercicio <small>Aparece cada vez que lo hagas: altura del asiento, agarre…</small>
          <input type="text" maxLength={500} value={fija} autoFocus placeholder="Ej.: asiento en 4, agarre cerrado" onChange={e => onFija(e.target.value)} onBlur={() => setEditando(false)} />
        </label>
        : <button type="button" className="fx-contar fx-nota-agregar" onClick={() => setEditando(true)}>📌 Agregar nota fija</button>}
  </div>
}

export function NotaHoy({ texto, onCambiar }: { texto: string; onCambiar: (t: string) => void }) {
  return <label className="fx-nota-campo fx-nota-hoy">📝 Nota de hoy <small>La vas a ver la próxima vez que hagas este ejercicio.</small>
    <textarea maxLength={1000} rows={2} value={texto} placeholder="Ej.: la última serie costó mucho" onChange={e => onCambiar(e.target.value)} />
  </label>
}
