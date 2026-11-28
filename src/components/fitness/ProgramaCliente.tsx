'use client'
import { useEffect, useState } from 'react'
import { semanasTotales, type Fase } from '@/lib/fitness/programas'
import { todayLocal } from '@/lib/localDate'
import { fitApi, mensajeError } from './api'
import { LineaFases } from './ProgramasProfe'
import { vibrar } from './efectos'

// El programa por fases del cliente, en su ficha: dónde está hoy en la línea de
// tiempo, la fase actual y, en readaptación, los criterios para avanzar.

type Asignacion = { id: number; nombre: string; tipo: 'entrenamiento' | 'readaptacion'; inicio: string; fases: Fase[]; fase_actual: number; criterios: Record<string, boolean[]>; estado: 'activa' | 'cancelada' | 'completada'; sesiones: number }
const dias = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 864e5)
const ESTADO = { activa: 'En curso', cancelada: 'Cancelado', completada: 'Completado' } as const

export default function ProgramaCliente({ clienteId }: { clienteId: number }) {
  const [lista, setLista] = useState<Asignacion[] | null>(null)
  const [programas, setProgramas] = useState<{ id: number; nombre: string }[]>([])
  const [nuevo, setNuevo] = useState({ id: '', inicio: todayLocal() })
  const [ocupado, setOcupado] = useState<number | 'nuevo' | null>(null)
  const [aviso, setAviso] = useState('')
  const [error, setError] = useState('')
  const cargar = () => fitApi(`programas?cliente_id=${clienteId}`).then(r => setLista(r.asignaciones || [])).catch(e => { setError(mensajeError(e)); setLista([]) })
  useEffect(() => { void cargar(); fitApi('programas').then(r => setProgramas(r.programas || [])).catch(() => {}) }, [clienteId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function patch(a: Asignacion, cuerpo: object, msg: string) {
    setOcupado(a.id); setError(''); setAviso('')
    try { const r = await fitApi('programas', 'PATCH', { id: a.id, ...cuerpo }); vibrar([10, 40, 10]); setAviso(r.completada ? `«${a.nombre}» completado. ¡Alta!` : msg.replace('{n}', String(r.sesiones ?? ''))); await cargar() }
    catch (e) { setError(mensajeError(e)) } finally { setOcupado(null) }
  }
  async function asignar() {
    setOcupado('nuevo'); setError(''); setAviso('')
    try { const r = await fitApi('programas', 'POST', { accion: 'asignar', id: Number(nuevo.id), cliente_id: clienteId, inicio: nuevo.inicio }); setAviso(`Programa asignado: ${r.sesiones} sesiones cargadas en su calendario.`); setNuevo({ ...nuevo, id: '' }); await cargar() }
    catch (e) { setError(mensajeError(e)) } finally { setOcupado(null) }
  }
  const tildar = (a: Asignacion, k: number) => {
    vibrar(6)
    const clave = String(a.fase_actual), f = a.fases[a.fase_actual]
    const marcados = Array.from({ length: f.criterios.length }, (_, i) => !!a.criterios?.[clave]?.[i])
    marcados[k] = !marcados[k]
    setLista(l => l?.map(x => x.id === a.id ? { ...x, criterios: { ...x.criterios, [clave]: marcados } } : x) || null)
    void fitApi('programas', 'PATCH', { id: a.id, criterios: { [clave]: marcados } }).catch(e => setError(mensajeError(e)))
  }

  if (!lista) return <p>Cargando programa…</p>
  const hoy = todayLocal()
  return (
    <section className="pc">
      {error && <p role="alert" className="fit-error">{error}</p>}{aviso && <p role="status" className="fit-done">{aviso}</p>}
      {!lista.length && <p className="fit-nota">No tiene programas por fases. Asignale uno y se cargan todas sus sesiones en el calendario.</p>}
      {lista.map(a => {
        const total = semanasTotales(a.fases)
        const transcurridos = dias(a.inicio, hoy)
        const semana = Math.floor(transcurridos / 7)
        // Entrenamiento: la fase sale del calendario. Readaptación: la fija el profe al avanzar.
        let faseHoy = a.fase_actual
        if (a.tipo === 'entrenamiento') { let acc = 0; faseHoy = a.fases.findIndex(f => (acc += f.semanas) > semana); if (faseHoy < 0) faseHoy = a.fases.length - 1 }
        const semanasAntes = semanasTotales(a.fases.slice(0, faseHoy))
        const hoyPct = a.tipo === 'entrenamiento' ? transcurridos / (total * 7) * 100 : (semanasAntes + a.fases[faseHoy].semanas / 2) / total * 100
        const f = a.fases[faseHoy]
        const marcados = a.criterios?.[String(a.fase_actual)] || []
        const cumplidos = f.criterios.filter((_, i) => marcados[i]).length
        const ultima = a.fase_actual === a.fases.length - 1
        const activa = a.estado === 'activa'
        return (
          <article key={a.id} className={`fit-card pc-asig${activa ? '' : ' pc-cerrada'}`} style={{ ['--c' as any]: f.color }}>
            <div className="fit-header"><div><p className="fit-eyebrow">{a.tipo === 'readaptacion' ? 'Readaptación' : 'Programa'} · {ESTADO[a.estado]}</p><h3>{a.nombre}</h3>
              <p className="fit-nota">Desde el {a.inicio.split('-').reverse().join('/')} · {total} semanas · {a.sesiones} sesiones cargadas</p></div>
              {activa && <button className="fit-peligro" disabled={ocupado === a.id} onClick={() => { if (confirm('¿Cancelar el programa? Se borran sus sesiones futuras que todavía no empezó.')) void patch(a, { cancelar: true }, 'Programa cancelado: se quitaron sus sesiones futuras.') }}>Cancelar</button>}</div>
            <LineaFases fases={a.fases} actual={activa ? faseHoy : undefined} hoyPct={activa && semana >= 0 ? hoyPct : undefined} alto={40} />
            {activa && transcurridos < 0 && <p className="fit-nota">Empieza en {-transcurridos} {transcurridos === -1 ? 'día' : 'días'}.</p>}
            {activa && transcurridos >= 0 && <div className="pc-actual">
              <span className="pc-num">{faseHoy + 1}<small>/{a.fases.length}</small></span>
              <div><strong>{f.nombre}</strong>{f.objetivo && <p>{f.objetivo}</p>}
                {a.tipo === 'entrenamiento' && <p className="fit-nota">Semana {Math.min(f.semanas, semana - semanasAntes + 1)} de {f.semanas}{f.progresion_pct ? ` · carga ${f.progresion_pct > 0 ? '+' : ''}${f.progresion_pct}% por semana` : ''}{f.descarga ? ' · cierra con descarga' : ''}</p>}</div>
            </div>}
            {activa && a.tipo === 'readaptacion' && <div className="pc-criterios">
              {f.criterios.length > 0 && <>
                <div className="pc-crit-cab"><p className="fit-eyebrow">{ultima ? 'Criterios de alta' : 'Para pasar a la fase siguiente'}</p><b>{cumplidos}/{f.criterios.length}</b></div>
                <div className="pc-crit-barra" role="progressbar" aria-valuemin={0} aria-valuemax={f.criterios.length} aria-valuenow={cumplidos} aria-label="Criterios cumplidos"><span style={{ width: `${cumplidos / f.criterios.length * 100}%` }} /></div>
                <ul>{f.criterios.map((c, k) => <li key={k}><label className={marcados[k] ? 'pc-ok' : undefined}><input type="checkbox" checked={!!marcados[k]} onChange={() => tildar(a, k)} /><span>{c}</span></label></li>)}</ul>
              </>}
              <button className={`pc-avanzar${cumplidos === f.criterios.length ? ' fit-primary' : ''}`} disabled={ocupado === a.id}
                onClick={() => { if (cumplidos < f.criterios.length && !confirm('Todavía hay criterios sin cumplir. ¿Avanzar igual?')) return; void patch(a, { avanzar: true, desde: hoy }, `Pasó a «${a.fases[a.fase_actual + 1]?.nombre}»: {n} sesiones nuevas en su calendario.`) }}>
                {ocupado === a.id ? 'Cargando…' : ultima ? 'Dar de alta ✓' : `Pasar a «${a.fases[a.fase_actual + 1].nombre}» →`}</button>
            </div>}
          </article>
        )
      })}
      {programas.length > 0 && <div className="fit-card pc-nuevo">
        <h3>Asignar un programa</h3>
        <div className="fit-filters">
          <label>Programa<select value={nuevo.id} onChange={e => setNuevo({ ...nuevo, id: e.target.value })}><option value="">Elegí…</option>{programas.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
          <label>Empieza la semana del<input type="date" value={nuevo.inicio} onChange={e => setNuevo({ ...nuevo, inicio: e.target.value })} /></label>
        </div>
        <button className="fit-primary" disabled={!nuevo.id || ocupado === 'nuevo'} onClick={asignar}>{ocupado === 'nuevo' ? 'Cargando sesiones…' : 'Asignar'}</button>
      </div>}
    </section>
  )
}
