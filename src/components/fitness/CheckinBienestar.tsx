'use client'
import { useEffect, useRef, useState } from 'react'
import { todayLocal } from '@/lib/localDate'
import { ESCALAS, TIPOS_DOLOR, puntajeReadiness, semaforo, sugerencia, COLOR_SEMAFORO, nombreZona, zonaId, type EscalaKey, type Dolor, type Zona } from '@/lib/fitness/bienestar'
import { fitApi, mensajeError } from './api'
import { vibrar } from './efectos'
import Bodychart, { colorCalor } from './Bodychart'

// El check-in de antes de entrenar: cuatro toques y, si duele algo, dónde.
// El puntaje se calcula en vivo mientras contesta; al guardar, el anillo cuenta
// hasta el número y aparece qué conviene hacer hoy.

type Respuestas = Partial<Record<EscalaKey, number>>
const ETIQUETA_TIPO: Record<typeof TIPOS_DOLOR[number], string> = { dolor: 'Dolor', molestia: 'Molestia', rigidez: 'Rigidez' }

export default function CheckinBienestar() {
  const hoy = todayLocal()
  const [estado, setEstado] = useState<'cargando' | 'oculto' | 'form' | 'hecho'>('cargando')
  const [r, setR] = useState<Respuestas>({})
  const [historialCiclo, setHistorialCiclo] = useState<{ fecha: string; ciclo: string; puntaje: number }[]>([])
  const [ciclo, setCiclo] = useState('')
  const [admiteCiclo, setAdmiteCiclo] = useState(false)
  const [duele, setDuele] = useState<boolean | null>(null)
  const [dolores, setDolores] = useState<Dolor[]>([])
  const [vista, setVista] = useState<'frente' | 'espalda'>('frente')
  const [editando, setEditando] = useState<string | null>(null)
  const [resultado, setResultado] = useState<{ puntaje: number; titulo: string; texto: string } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fitApi(`bienestar?fecha=${hoy}`).then(d => {
      if (!d.disponible) return setEstado('oculto')
      setAdmiteCiclo(!!d.admite_ciclo)
      setCiclo(d.checkin?.ciclo || '')
      setHistorialCiclo((d.checkins || []).filter((k: { ciclo?: string }) => !!k.ciclo))
      if (d.checkin) {
        const k = d.checkin
        setR({ sueno: k.sueno, energia: k.energia, estres: k.estres, animo: k.animo })
        setDolores(k.dolores || []); setDuele((k.dolores || []).length > 0)
        setResultado({ puntaje: k.puntaje, ...sugerencia(k.puntaje, k.dolores || []) }); setEstado('hecho')
      } else setEstado('form')
    }).catch(() => setEstado('oculto'))
  }, [hoy])

  const completo = ESCALAS.every(e => r[e.key]) && duele !== null && (!duele || dolores.length > 0)
  const vivo = ESCALAS.every(e => r[e.key]) ? puntajeReadiness({ ...(r as Required<Respuestas>), dolores: duele ? dolores : [] }) : null
  const marcas = Object.fromEntries(dolores.map(d => [zonaId(d), d.intensidad]))
  const actual = editando ? dolores.find(d => zonaId(d) === editando) : null

  function tocarZona(z: Zona) {
    vibrar(8)
    if (dolores.some(d => zonaId(d) === z.id)) { setEditando(z.id); return }
    setDolores(ds => [...ds, { vista: z.vista, zona: z.zona, lado: z.lado, intensidad: 4, tipo: 'molestia' }])
    setEditando(z.id)
  }
  const cambiarDolor = (c: Partial<Dolor>) => setDolores(ds => ds.map(d => zonaId(d) === editando ? { ...d, ...c } : d))

  async function guardar() {
    if (!completo || guardando) return
    setGuardando(true); setError('')
    try {
      const d = await fitApi('bienestar', 'POST', { fecha: hoy, ...r, ...(admiteCiclo ? { ciclo: ciclo || null } : {}), dolores: duele ? dolores : [] })
      vibrar([10, 40, 10])
      setHistorialCiclo(prev => [...prev.filter(k => k.fecha !== hoy), ...(ciclo ? [{fecha:hoy,ciclo,puntaje:d.puntaje}] : [])])
      setResultado({ puntaje: d.puntaje, ...d.sugerencia }); setEstado('hecho'); setEditando(null)
    } catch (e) { setError(mensajeError(e)) } finally { setGuardando(false) }
  }

  const cicloReciente = historialCiclo.length > 0 && <details className="ck-escala">
    <summary>Mi ciclo y bienestar · últimos 30 días</summary>
    <ul>{historialCiclo.map(k => <li key={k.fecha}>{k.fecha.split('-').reverse().join('/')} · {k.ciclo} · bienestar {k.puntaje}/100</li>)}</ul>
  </details>
  if (estado === 'cargando' || estado === 'oculto') return null
  if (estado === 'hecho' && resultado) return <><ResultadoCheckin res={resultado} zonas={(duele ? dolores : []).map(d => nombreZona(d.zona, d.vista, d.lado))} onRehacer={() => setEstado('form')} />{cicloReciente}</>

  return (
    <section className="fit-card ck" aria-labelledby="ck-titulo">
      <div className="ck-cabecera">
        <div><p className="fit-eyebrow">Check-in · 10 segundos</p><h2 id="ck-titulo">¿Cómo llegás hoy?</h2></div>
        {vivo !== null && <AnilloReadiness puntaje={vivo} chico />}
      </div>
      {ESCALAS.map(e => (
        <fieldset key={e.key} className="ck-escala">
          <legend>{e.pregunta}</legend>
          <div className="ck-caras" role="radiogroup" aria-label={e.label}>
            {e.caras.map((cara, i) => (
              <button key={i} type="button" role="radio" aria-checked={r[e.key] === i + 1} aria-label={`${i + 1} de 5${i === 0 ? `, ${e.extremos[0]}` : i === 4 ? `, ${e.extremos[1]}` : ''}`}
                className={r[e.key] === i + 1 ? 'ck-on' : undefined} onClick={() => { vibrar(6); setR(v => ({ ...v, [e.key]: i + 1 })) }}>{cara}</button>
            ))}
          </div>
          <div className="ck-extremos"><span>{e.extremos[0]}</span><span>{e.extremos[1]}</span></div>
        </fieldset>
      ))}
      <fieldset className="ck-escala">
        <legend>¿Te duele o molesta algo?</legend>
        <div className="ck-sino">
          <button type="button" aria-pressed={duele === false} onClick={() => { setDuele(false); setEditando(null) }}>No, nada</button>
          <button type="button" aria-pressed={duele === true} onClick={() => setDuele(true)}>Sí, marcarlo</button>
        </div>
      </fieldset>
      {admiteCiclo && <label>Ciclo menstrual (opcional, solo visible para vos)
        <select value={ciclo} onChange={e => setCiclo(e.target.value)}>
          <option value="">Sin registrar</option><option value="menstruación">Menstruación</option>
          <option value="manchado">Manchado</option><option value="sin sangrado">Sin sangrado</option>
        </select></label>}
      {duele && (
        <div className="ck-cuerpo">
          <div className="ck-cuerpo-dibujo">
            <Bodychart vista={vista} onVista={setVista} modo="marcar" marcas={marcas} seleccion={editando} onZona={tocarZona} alto={380} />
          </div>
          <div className="ck-cuerpo-detalle">
            {!dolores.length && <p className="fit-nota">Tocá en el dibujo dónde te duele. Podés marcar varias zonas.</p>}
            {actual ? (
              <div className="ck-zona">
                <strong>{nombreZona(actual.zona, actual.vista, actual.lado)}</strong>
                <label className="ck-intensidad">Intensidad <b style={{ color: colorCalor(actual.intensidad / 10) }}>{actual.intensidad}/10</b>
                  <input type="range" min={1} max={10} value={actual.intensidad} onChange={ev => cambiarDolor({ intensidad: Number(ev.target.value) })}
                    style={{ ['--pct' as any]: `${(actual.intensidad - 1) / 9 * 100}%` }} />
                </label>
                <div className="ck-tipos">{TIPOS_DOLOR.map(t => <button key={t} type="button" aria-pressed={actual.tipo === t} onClick={() => cambiarDolor({ tipo: t })}>{ETIQUETA_TIPO[t]}</button>)}</div>
                <div className="fit-actions"><button type="button" onClick={() => setEditando(null)}>Listo</button>
                  <button type="button" className="fit-peligro" onClick={() => { setDolores(ds => ds.filter(d => zonaId(d) !== editando)); setEditando(null) }}>Quitar</button></div>
              </div>
            ) : dolores.length > 0 && (
              <ul className="ck-lista">{dolores.map(d => (
                <li key={zonaId(d)}><button type="button" onClick={() => { setVista(d.vista); setEditando(zonaId(d)) }}>
                  <span className="ck-punto" style={{ background: colorCalor(d.intensidad / 10) }} />{nombreZona(d.zona, d.vista, d.lado)} · {d.intensidad}/10 · {ETIQUETA_TIPO[d.tipo].toLowerCase()}
                </button></li>
              ))}</ul>
            )}
          </div>
        </div>
      )}
      {error && <p role="alert" className="fit-error">{error}</p>}
      <button className="fit-primary fit-grande" disabled={!completo || guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Listo, ver mi readiness'}</button>
    </section>
  )
}

/** El anillo del puntaje: se dibuja con un conic-gradient y el número cuenta hasta el valor. */
export function AnilloReadiness({ puntaje, chico = false }: { puntaje: number; chico?: boolean }) {
  const [mostrado, setMostrado] = useState(chico ? puntaje : 0)
  const anterior = useRef(chico ? puntaje : 0)
  useEffect(() => {
    const desde = anterior.current, t0 = performance.now(), dur = chico ? 250 : 900
    let raf = 0
    const paso = (t: number) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3)
      setMostrado(Math.round(desde + (puntaje - desde) * e))
      if (k < 1) raf = requestAnimationFrame(paso); else anterior.current = puntaje
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [puntaje, chico])
  const color = COLOR_SEMAFORO[semaforo(mostrado)]
  return (
    <div className={`ck-anillo${chico ? ' ck-anillo-chico' : ''}`} style={{ ['--p' as any]: mostrado, ['--c' as any]: color }} role="img" aria-label={`Readiness ${puntaje} de 100`}>
      <span>{mostrado}</span>
    </div>
  )
}

function ResultadoCheckin({ res, zonas, onRehacer }: { res: { puntaje: number; titulo: string; texto: string }; zonas: string[]; onRehacer: () => void }) {
  const sem = semaforo(res.puntaje)
  return (
    <section className={`fit-card ck ck-hecho ck-${sem}`} aria-live="polite">
      <AnilloReadiness puntaje={res.puntaje} />
      <div className="ck-hecho-texto">
        <p className="fit-eyebrow">Readiness de hoy</p>
        <h2>{res.titulo}</h2>
        <p>{res.texto}</p>
        {zonas.length > 0 && <p className="fit-nota">Marcaste: {zonas.join(', ')}. Tu profe lo ve en tu ficha.</p>}
        <button type="button" className="ck-rehacer" onClick={onRehacer}>Cambiar respuestas</button>
      </div>
    </section>
  )
}
