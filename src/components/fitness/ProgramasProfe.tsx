'use client'
import { useEffect, useMemo, useState } from 'react'
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, Cell, CartesianGrid } from 'recharts'
import { DIAS, COLORES_FASE, curvaPeriodizacion, semanasTotales, type Fase, type Programa } from '@/lib/fitness/programas'
import type { PlanSesion } from '@/lib/fitness/sesiones'
import { todayLocal } from '@/lib/localDate'
import { fitApi, mensajeError } from './api'

// Programas por fases (mesociclos): la galería de programas listos, el
// constructor con la línea de tiempo y la curva de periodización en vivo, y la
// asignación a un cliente.

type ProgramaGuardado = Programa & { id: number }
type Base = { clave: string; nombre: string; objetivo: string; tipo: string; nivel: string; icono: string; fases: { nombre: string; semanas: number; color: string; dias: number; sesiones: string[] }[] }
type Plantilla = { id: number; nombre: string; sesiones: { dia: number; plan: PlanSesion }[] }

const faseNueva = (i: number): Fase => ({ nombre: `Fase ${i + 1}`, objetivo: '', color: COLORES_FASE[i % COLORES_FASE.length], semanas: 4, dias: [], progresion_pct: 2.5, descarga: false, criterios: [] })
const ejercicios = (plan: PlanSesion) => plan.bloques.reduce((n, b) => n + b.ejercicios.length, 0)

/** La línea de tiempo: cada fase ocupa su proporción de semanas. */
export function LineaFases({ fases, actual, hoyPct, alto = 30 }: { fases: { nombre: string; semanas: number; color: string }[]; actual?: number; hoyPct?: number; alto?: number }) {
  const total = Math.max(1, semanasTotales(fases))
  return (
    <div className="pp-linea" style={{ height: alto }} role="img" aria-label={fases.map(f => `${f.nombre}: ${f.semanas} semanas`).join(', ')}>
      {fases.map((f, i) => (
        <div key={i} className={`pp-tramo${actual === i ? ' pp-tramo-actual' : ''}${actual !== undefined && i < actual ? ' pp-tramo-hecho' : ''}`}
          style={{ flex: f.semanas / total, ['--c' as any]: f.color }} title={`${f.nombre} · ${f.semanas} sem`}>
          <span>{f.nombre}</span><small>{f.semanas}s</small>
        </div>
      ))}
      {hoyPct !== undefined && hoyPct >= 0 && hoyPct <= 100 && <i className="pp-hoy" style={{ left: `${hoyPct}%` }} aria-hidden><b>hoy</b></i>}
    </div>
  )
}

export default function ProgramasProfe() {
  const [d, setD] = useState<{ programas: ProgramaGuardado[]; base: Base[] } | null>(null)
  const [disponible, setDisponible] = useState(true)
  const [editor, setEditor] = useState<(Programa & { id?: number }) | null>(null)
  const [asignar, setAsignar] = useState<ProgramaGuardado | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [aviso, setAviso] = useState('')
  const [error, setError] = useState('')
  const cargar = () => fitApi('programas').then(r => { if (r.disponible === false) setDisponible(false); setD({ programas: r.programas || [], base: r.base || [] }) })
    .catch(e => { setError(mensajeError(e)); setD({ programas: [], base: [] }) })
  useEffect(() => { void cargar() }, [])

  async function copiar(b: Base) {
    setOcupado(b.clave); setError(''); setAviso('')
    try { await fitApi('programas', 'POST', { accion: 'copiar_base', clave: b.clave }); setAviso(`«${b.nombre}» quedó en tus programas. Ajustalo a gusto y asignalo.`); await cargar() }
    catch (e) { setError(mensajeError(e)) } finally { setOcupado(null) }
  }
  async function borrar(p: ProgramaGuardado) {
    if (!confirm(`¿Borrar «${p.nombre}»? Lo ya asignado a clientes no cambia.`)) return
    try { await fitApi(`programas?id=${p.id}`, 'DELETE'); await cargar() } catch (e) { setError(mensajeError(e)) }
  }

  if (!disponible) return <section className="fit-card"><p className="fit-nota">Los programas por fases se activan cuando se ejecuten las migraciones de Fitness.</p></section>
  if (editor) return <Editor inicial={editor} onCerrar={ok => { setEditor(null); if (ok) void cargar() }} />
  if (!d) return <p>Cargando programas…</p>

  return (
    <section className="pp">
      <header className="fit-header"><div><p className="fit-eyebrow">Periodización</p><h2>Programas por fases</h2>
        <p className="fit-nota">Mesociclos de varias semanas: armás las fases una vez y se cargan solas en el calendario del cliente, con la progresión de carga aplicada.</p></div>
        <button className="fit-primary" onClick={() => setEditor({ nombre: '', objetivo: '', tipo: 'entrenamiento', fases: [faseNueva(0)] })}>+ Nuevo programa</button></header>
      {error && <p role="alert" className="fit-error">{error}</p>}{aviso && <p role="status" className="fit-done">{aviso}</p>}

      <h3 className="pp-subtitulo">Programas listos</h3>
      <div className="pp-galeria">{d.base.map(b => (
        <article key={b.clave} className="fit-card pp-base">
          <div className="pp-base-cab"><span className="pp-icono" aria-hidden>{b.icono}</span><div><strong>{b.nombre}</strong><small>{b.nivel} · {semanasTotales(b.fases)} semanas{b.tipo === 'readaptacion' ? ' · por criterios' : ''}</small></div></div>
          <p>{b.objetivo}</p>
          <LineaFases fases={b.fases} />
          <ul className="pp-base-fases">{b.fases.map((f, i) => <li key={i} style={{ ['--c' as any]: f.color }}><b>{f.nombre}</b> {f.dias} días/sem · {f.sesiones.join(' · ')}</li>)}</ul>
          <button type="button" disabled={ocupado === b.clave} onClick={() => copiar(b)}>{ocupado === b.clave ? 'Copiando…' : 'Copiar a mis programas'}</button>
        </article>
      ))}</div>

      <h3 className="pp-subtitulo">Mis programas</h3>
      {!d.programas.length ? <p className="fit-nota">Todavía no tenés programas. Copiá uno listo o creá el tuyo.</p> : (
        <div className="pp-galeria">{d.programas.map(p => (
          <article key={p.id} className="fit-card pp-mio">
            <div className="pp-base-cab"><span className="pp-icono" aria-hidden>{p.tipo === 'readaptacion' ? '🩹' : '📈'}</span><div><strong>{p.nombre}</strong>
              <small>{p.fases.length} {p.fases.length === 1 ? 'fase' : 'fases'} · {semanasTotales(p.fases)} semanas{p.tipo === 'readaptacion' ? ' · readaptación' : ''}</small></div></div>
            {p.objetivo && <p>{p.objetivo}</p>}
            <LineaFases fases={p.fases} />
            <div className="fit-actions"><button className="fit-primary" onClick={() => setAsignar(p)}>Asignar</button><button onClick={() => setEditor(structuredClone(p))}>Editar</button><button className="fit-peligro" onClick={() => borrar(p)}>Borrar</button></div>
          </article>
        ))}</div>
      )}
      {asignar && <Asignar programa={asignar} onCerrar={msg => { setAsignar(null); if (msg) setAviso(msg) }} />}
    </section>
  )
}

function Asignar({ programa, onCerrar }: { programa: ProgramaGuardado; onCerrar: (msg?: string) => void }) {
  const [clientes, setClientes] = useState<{ id: number; nombre: string; activo: boolean }[]>([])
  const [cliente, setCliente] = useState('')
  const [inicio, setInicio] = useState(todayLocal())
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { fitApi('clientes').then(c => setClientes((c.clientes || []).filter((x: any) => x.activo))).catch(() => {}) }, [])
  const f0 = programa.fases[0]
  const sesiones = programa.tipo === 'readaptacion' ? f0.dias.length * f0.semanas : programa.fases.reduce((s, f) => s + f.dias.length * f.semanas, 0)
  async function ok() {
    setOcupado(true); setError('')
    try {
      const r = await fitApi('programas', 'POST', { accion: 'asignar', id: programa.id, cliente_id: Number(cliente), inicio })
      onCerrar(`«${programa.nombre}» asignado a ${clientes.find(c => c.id === Number(cliente))?.nombre}: ${r.sesiones} sesiones en ${r.semanas} semanas, ya en su calendario.`)
    } catch (e) { setError(mensajeError(e)) } finally { setOcupado(false) }
  }
  return (
    <div className="pp-modal" role="dialog" aria-modal="true" aria-labelledby="pp-asignar-t" onClick={e => { if (e.target === e.currentTarget) onCerrar() }}>
      <section className="fit-card pp-modal-caja">
        <h3 id="pp-asignar-t">Asignar «{programa.nombre}»</h3>
        <LineaFases fases={programa.fases} />
        <div className="fit-filters">
          <label>Cliente<select value={cliente} onChange={e => setCliente(e.target.value)}><option value="">Elegí…</option>{clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
          <label>Empieza la semana del<input type="date" value={inicio} onChange={e => setInicio(e.target.value)} /></label>
        </div>
        <p className="fit-nota">{programa.tipo === 'readaptacion'
          ? `Se cargan las ${sesiones} sesiones de la primera fase. Las siguientes las habilitás desde su ficha cuando cumpla los criterios.`
          : `Se cargan ${sesiones} sesiones en ${semanasTotales(programa.fases)} semanas, con la progresión de carga ya aplicada semana a semana.`}</p>
        {error && <p role="alert" className="fit-error">{error}</p>}
        <div className="fit-actions"><button type="button" onClick={() => onCerrar()}>Cancelar</button><button className="fit-primary" disabled={!cliente || ocupado} onClick={ok}>{ocupado ? 'Cargando sesiones…' : 'Asignar'}</button></div>
      </section>
    </div>
  )
}

function Stepper({ valor, texto, menos, mas }: { valor: number; texto: string; menos: () => void; mas: () => void }) {
  return <div className="pp-stepper"><button type="button" aria-label="Menos" onClick={menos}>−</button><b aria-live="polite" data-v={valor}>{texto}</b><button type="button" aria-label="Más" onClick={mas}>+</button></div>
}

function Editor({ inicial, onCerrar }: { inicial: Programa & { id?: number }; onCerrar: (guardado: boolean) => void }) {
  const [p, setP] = useState(inicial)
  const [plantillas, setPlantillas] = useState<Plantilla[]>([])
  const [eligiendo, setEligiendo] = useState<{ fase: number; dia: number } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { fitApi('plantillas').then(r => setPlantillas(r.plantillas || [])).catch(() => {}) }, [])
  const curva = useMemo(() => p.fases.some(f => f.dias.length) ? curvaPeriodizacion(p.fases) : [], [p.fases])
  const cambiarFase = (i: number, c: Partial<Fase>) => setP(v => ({ ...v, fases: v.fases.map((f, j) => j === i ? { ...f, ...c } : f) }))
  const ponerSesion = (fase: number, dia: number, plan: PlanSesion | null) => setP(v => ({ ...v, fases: v.fases.map((f, j) => j !== fase ? f : {
    ...f, dias: plan ? [...f.dias.filter(x => x.dia !== dia), { dia, plan: structuredClone(plan) }].sort((a, b) => a.dia - b.dia) : f.dias.filter(x => x.dia !== dia) }) }))
  const copiarSemana = (desde: number, hacia: number) => setP(v => ({ ...v, fases: v.fases.map((f, j) => j === hacia ? { ...f, dias: structuredClone(v.fases[desde].dias) } : f) }))
  async function guardar() {
    setGuardando(true); setError('')
    try {
      const vacia = p.fases.find(f => !f.dias.length)
      if (vacia) throw new Error(`La fase «${vacia.nombre}» no tiene sesiones: elegí al menos un día.`)
      const limpio = { ...p, fases: p.fases.map(f => ({ ...f, criterios: f.criterios.map(c => c.trim()).filter(Boolean) })) }
      await fitApi('programas', p.id ? 'PUT' : 'POST', limpio)
      onCerrar(true)
    } catch (e) { setError(mensajeError(e)) } finally { setGuardando(false) }
  }
  return (
    <section className="pp">
      <header className="fit-header"><h2>{p.id ? 'Editar programa' : 'Nuevo programa'}</h2>
        <div className="fit-actions"><button type="button" onClick={() => onCerrar(false)}>Cancelar</button>
          <button className="fit-primary" disabled={guardando || p.nombre.trim().length < 2} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar programa'}</button></div></header>
      {error && <p role="alert" className="fit-error">{error}</p>}
      <div className="fit-card fit-form">
        <div className="fit-filters">
          <label>Nombre<input value={p.nombre} maxLength={150} placeholder="Ej.: Hipertrofia 12 semanas" onChange={e => setP({ ...p, nombre: e.target.value })} /></label>
          <label>Tipo<select value={p.tipo} onChange={e => setP({ ...p, tipo: e.target.value as Programa['tipo'] })}><option value="entrenamiento">Entrenamiento (avanza por semanas)</option><option value="readaptacion">Readaptación (avanza por criterios)</option></select></label>
        </div>
        <label>Objetivo<input value={p.objetivo} maxLength={1000} placeholder="Para qué es este programa" onChange={e => setP({ ...p, objetivo: e.target.value })} /></label>
      </div>

      <section className="fit-card pp-vista">
        <div className="fit-header"><h3>Así queda el programa</h3><span className="fit-nota">{semanasTotales(p.fases)} semanas · {p.fases.reduce((s, f) => s + f.dias.length * f.semanas, 0)} sesiones</span></div>
        <LineaFases fases={p.fases} alto={38} />
        {curva.length > 1 ? <div className="fit-chart pp-curva" role="img" aria-label="Curva de periodización: volumen e intensidad por semana">
          <ResponsiveContainer width="100%" height={210}>
            <ComposedChart data={curva} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#2a2a2a" />
              <XAxis dataKey="semana" stroke="#8a8a8a" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => `S${v}`} />
              <YAxis domain={[0, 'auto']} stroke="#8a8a8a" fontSize={11} tickLine={false} axisLine={false} width={40} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,.04)' }} contentStyle={{ background: '#1b1b1b', border: '1px solid #2a2a2a', borderRadius: 10 }}
                formatter={(v: any, n: any) => [`${v}`, n === 'intensidad' ? 'Intensidad (inicio = 100)' : 'Volumen (máx. = 100)']}
                labelFormatter={(l: any) => { const c = curva.find(x => x.semana === Number(l)); return `Semana ${l} · ${c?.fase || ''}${c?.descarga ? ' (descarga)' : ''}` }} />
              <Bar dataKey="volumen" radius={[4, 4, 0, 0]} isAnimationActive>{curva.map((c, i) => <Cell key={i} fill={c.color} fillOpacity={c.descarga ? 0.35 : 0.8} />)}</Bar>
              <Line dataKey="intensidad" type="monotone" stroke="#f5f5f5" strokeWidth={2} dot={{ r: 3, fill: '#f5f5f5' }} />
            </ComposedChart>
          </ResponsiveContainer>
          <p className="fit-nota"><span className="pp-ley pp-ley-barra" /> Volumen semanal (series × reps), con el color de cada fase; las descargas, más tenues. <span className="pp-ley pp-ley-linea" /> Intensidad: la carga relativa con la progresión.</p>
        </div> : <p className="fit-nota">Cargá sesiones en las fases y acá aparece la curva de volumen e intensidad semana a semana.</p>}
      </section>

      {p.fases.map((f, i) => (
        <section key={i} className="fit-card pp-fase" style={{ ['--c' as any]: f.color }}>
          <div className="pp-fase-cab">
            <span className="pp-fase-num">{i + 1}</span>
            <input className="pp-fase-nombre" value={f.nombre} maxLength={60} onChange={e => cambiarFase(i, { nombre: e.target.value })} aria-label="Nombre de la fase" />
            <div className="pp-colores" role="radiogroup" aria-label="Color de la fase">{COLORES_FASE.map(c => <button key={c} type="button" role="radio" aria-checked={f.color === c} aria-label={`Color ${c}`} style={{ background: c }} onClick={() => cambiarFase(i, { color: c })} />)}</div>
            <div className="qp-orden">
              <button type="button" aria-label="Subir fase" disabled={i === 0} onClick={() => setP(v => { const fs = [...v.fases]; [fs[i - 1], fs[i]] = [fs[i], fs[i - 1]]; return { ...v, fases: fs } })}>↑</button>
              <button type="button" aria-label="Quitar fase" disabled={p.fases.length === 1} onClick={() => setP(v => ({ ...v, fases: v.fases.filter((_, j) => j !== i) }))}>✕</button>
            </div>
          </div>
          <input className="pp-fase-obj" value={f.objetivo} maxLength={300} placeholder="Objetivo de la fase (ej.: hipertrofia, RIR 2)" aria-label="Objetivo de la fase" onChange={e => cambiarFase(i, { objetivo: e.target.value })} />
          <div className="pp-params">
            <label>Semanas<Stepper valor={f.semanas} texto={String(f.semanas)} menos={() => cambiarFase(i, { semanas: Math.max(1, f.semanas - 1) })} mas={() => cambiarFase(i, { semanas: Math.min(16, f.semanas + 1) })} /></label>
            <label>Progresión semanal de carga<Stepper valor={f.progresion_pct} texto={`${f.progresion_pct > 0 ? '+' : ''}${f.progresion_pct}%`}
              menos={() => cambiarFase(i, { progresion_pct: Math.max(-10, Math.round((f.progresion_pct - 0.5) * 10) / 10) })} mas={() => cambiarFase(i, { progresion_pct: Math.min(15, Math.round((f.progresion_pct + 0.5) * 10) / 10) })} /></label>
            <label className="fit-toggle"><input type="checkbox" checked={f.descarga} disabled={f.semanas < 2} onChange={e => cambiarFase(i, { descarga: e.target.checked })} /> Última semana de descarga</label>
          </div>
          <div className="pp-semana">{DIAS.map((nombre, dia) => {
            const s = f.dias.find(x => x.dia === dia)
            return (
              <div key={dia} className={`pp-dia${s ? ' pp-dia-lleno' : ''}`}>
                <small>{nombre}</small>
                {s ? <><strong title={s.plan.titulo}>{s.plan.titulo}</strong><span>{ejercicios(s.plan)} ejercicios</span>
                  <div className="pp-dia-acc"><button type="button" onClick={() => setEligiendo({ fase: i, dia })}>Cambiar</button><button type="button" aria-label={`Quitar la sesión del ${nombre}`} onClick={() => ponerSesion(i, dia, null)}>✕</button></div></>
                  : <button type="button" className="pp-dia-mas" onClick={() => setEligiendo({ fase: i, dia })} aria-label={`Agregar sesión el ${nombre}`}>+</button>}
              </div>
            )
          })}</div>
          {i > 0 && !f.dias.length && p.fases[i - 1].dias.length > 0 && <button type="button" className="pp-copiar" onClick={() => copiarSemana(i - 1, i)}>Usar la misma semana que «{p.fases[i - 1].nombre}»</button>}
          {p.tipo === 'readaptacion' && <div className="pp-criterios">
            <p className="fit-eyebrow">{i === p.fases.length - 1 ? 'Criterios de alta' : 'Criterios para pasar a la fase siguiente'}</p>
            {f.criterios.map((c, k) => <div key={k} className="qp-opcion"><input value={c} maxLength={160} placeholder="Ej.: sin dolor al bajar escaleras" onChange={e => cambiarFase(i, { criterios: f.criterios.map((x, j) => j === k ? e.target.value : x) })} />
              <button type="button" aria-label="Quitar criterio" onClick={() => cambiarFase(i, { criterios: f.criterios.filter((_, j) => j !== k) })}>✕</button></div>)}
            <button type="button" disabled={f.criterios.length >= 10} onClick={() => cambiarFase(i, { criterios: [...f.criterios, ''] })}>+ Criterio</button>
          </div>}
        </section>
      ))}
      <button type="button" className="pp-agregar-fase" disabled={p.fases.length >= 8} onClick={() => setP(v => ({ ...v, fases: [...v.fases, faseNueva(v.fases.length)] }))}>+ Agregar fase</button>

      {eligiendo && (
        <div className="pp-modal" role="dialog" aria-modal="true" aria-label="Elegir sesión" onClick={e => { if (e.target === e.currentTarget) setEligiendo(null) }}>
          <section className="fit-card pp-modal-caja">
            <h3>Sesión del {DIAS[eligiendo.dia]} · {p.fases[eligiendo.fase].nombre}</h3>
            {!plantillas.length ? <p className="fit-nota">No tenés rutinas maestras. Armá una en «Rutinas maestras» o copiá un programa listo.</p> : (
              <div className="pp-elegir">{plantillas.map(t => (
                <div key={t.id}><p className="fit-eyebrow">{t.nombre}</p>
                  {t.sesiones.map((s, k) => <button key={k} type="button" onClick={() => { ponerSesion(eligiendo.fase, eligiendo.dia, s.plan); setEligiendo(null) }}>
                    <strong>{s.plan.titulo}</strong><small>{ejercicios(s.plan)} ejercicios</small></button>)}
                </div>
              ))}</div>
            )}
            <div className="fit-actions"><button type="button" onClick={() => setEligiendo(null)}>Cerrar</button></div>
          </section>
        </div>
      )}
    </section>
  )
}
