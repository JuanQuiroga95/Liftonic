'use client'
import { useEffect, useState } from 'react'
import { achicarImagen } from '@/lib/imagen'
import { todayLocal } from '@/lib/localDate'
import { estadoActividad, etiquetasActividad, cumplimiento, type ActividadCliente } from '@/lib/fitness/actividad'
import { edadEn } from '@/lib/fitness/validacion'
import { CRITERIO_RENDIMIENTO, type Rendimiento } from '@/lib/fitness/rendimiento'
import { CRITERIO_DESCARGA, zonaIntensidad, type Descarga } from '@/lib/fitness/intensidad'
import { fitApi, mensajeError } from './api'
import AnamnesisForm from './AnamnesisForm'
import CalendarioFitPanel from './CalendarioFitPanel'
import ProgresoPanel from './ProgresoPanel'
import CargaPanel from './CargaPanel'
import EvaluacionesFit from './EvaluacionesFit'
import NutricionProfe from './NutricionProfe'
import ChatFit from './ChatFit'
import HabitosPanel from './HabitosPanel'
import AsistenteProfe from './AsistenteProfe'
import BienestarProfe from './BienestarProfe'
import ProgramaCliente from './ProgramaCliente'
import InformeEvolucion from './InformeEvolucion'
import SemanaClientes from './SemanaClientes'
import { semaforo, COLOR_SEMAFORO } from '@/lib/fitness/bienestar'

export type Cliente = ActividadCliente & { plan_meses?: number; plan_inicio?: string | null; plan_vence?: string | null; deporte: string; club: string; club_foto_url: string; rendimiento?: Rendimiento; descarga?: Descarga; evaluaciones_pendientes?: number | null; lesiones?: string; condiciones?: string; ultima_evaluacion?: string; id: number; usuario_id: number; nombre: string; usuario: string; foto_url: string; telefono: string; fecha_nac: string; sexo: string; objetivo: string; activo: boolean; notas_privadas: string }
type Pendiente = { id: number; cliente_id: number; fecha: string; nombre: string }
type Pendientes = { semana: Pendiente[]; anteriores: Pendiente[]; disponible: boolean }
// Dos motivos de seguimiento distintos: no entrenar / no cumplir, y rendir menos con los mismos ejercicios.
const porInactividad = (c: Cliente) => ['amarillo', 'rojo'].includes(estadoActividad(c))
const porRendimiento = (c: Cliente) => c.rendimiento?.estado === 'caida'
// Tercer motivo, de planificación: varias semanas seguidas muy cerca del RM en un ejercicio.
const porDescarga = (c: Cliente) => c.descarga?.estado === 'descarga'
const CAPACIDAD_LOCAL = (u: number) => `fit-capacidad-${u}`
const fechaCorta = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })
const vacio = { plan_meses: 0, plan_inicio: '', plan_vence: '', deporte: '', club: '', club_foto_url: '', nombre: '', usuario: '', password: '', fecha_nac: '', sexo: '', objetivo: '', telefono: '', foto_url: '', notas_privadas: '', activo: true }
export default function ClientesPanel({ userId }: { userId: number }) {
  const [clientes, setClientes] = useState<Cliente[]>([])
  // El semáforo de readiness de cada cliente (último check-in de los últimos 3 días) y sus alertas de dolor.
  const [readiness, setReadiness] = useState<{ checkins: Record<number, { puntaje: number; fecha: string }>; alertas: Record<number, any[]> }>({ checkins: {}, alertas: {} })
  useEffect(() => {
    fitApi(`bienestar?resumen=1&hoy=${todayLocal()}`).then(d => {
      if (!d.disponible) return
      setReadiness({ checkins: Object.fromEntries((d.checkins || []).map((k: any) => [k.cliente_id, k])), alertas: d.alertas || {} })
    }).catch(() => {})
  }, [])
  const [seleccion, setSeleccion] = useState<Cliente | null>(null)
  const [tab, setTab] = useState('Resumen')
  const [estado, setEstado] = useState('todos')
  // Capacidad: vive en el servidor. undefined = cargando; null = sin configurar.
  const [capacidad, setCapacidad] = useState<number | null | undefined>(undefined)
  const [capacidadInput, setCapacidadInput] = useState('')
  const [capacidadMsg, setCapacidadMsg] = useState('')
  const [pendientes, setPendientes] = useState<Pendientes>({ semana: [], anteriores: [], disponible: false })
  const [abrirEval, setAbrirEval] = useState<number | null>(null)
  useEffect(() => {
    let vigente = true
    ;(async () => {
      try {
        let { capacidad: valor } = await fitApi('capacidad')
        // Valor viejo guardado en este navegador: se sube solo si el servidor no tiene uno.
        let local: number | null = null
        try { const v = Number(localStorage.getItem(CAPACIDAD_LOCAL(userId))); if (Number.isInteger(v) && v >= 1 && v <= 10000) local = v } catch { /* sin almacenamiento */ }
        if (valor === null && local !== null) valor = (await fitApi('capacidad', 'PUT', { capacidad: local, solo_si_vacia: true })).capacidad
        if (local !== null || valor !== null) try { localStorage.removeItem(CAPACIDAD_LOCAL(userId)) } catch { /* sin almacenamiento */ }
        if (vigente) { setCapacidad(valor); setCapacidadInput(valor === null ? '' : String(valor)) }
      } catch (e) { if (vigente) { setCapacidad(null); setCapacidadMsg(mensajeError(e)) } }
    })()
    return () => { vigente = false }
  }, [userId])
  async function guardarCapacidad(valor: number | null) {
    setCapacidadMsg('')
    if (valor !== null && !(Number.isInteger(valor) && valor >= 1 && valor <= 10000)) { setCapacidadMsg('Ingresá un número entero entre 1 y 10.000, o dejalo vacío.'); return }
    try { const r = await fitApi('capacidad', 'PUT', { capacidad: valor }); setCapacidad(r.capacidad); setCapacidadInput(r.capacidad === null ? '' : String(r.capacidad)); setCapacidadMsg('Capacidad guardada.') }
    catch (e) { setCapacidadMsg(mensajeError(e)) }
  }
  const [busqueda, setBusqueda] = useState('')
  const [form, setForm] = useState<typeof vacio & { id?: number } | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [cargando, setCargando] = useState(true)
  async function cargar() {
    const d = await fitApi(`clientes?hoy=${todayLocal()}`); setClientes(d.clientes); if (d.pendientes) setPendientes(d.pendientes); return d.clientes as Cliente[]
  }
  useEffect(() => {
    if (tab !== 'Resumen') return
    let vigente = true
    fitApi(`clientes?hoy=${todayLocal()}`).then(d => {
      if (!vigente) return
      setClientes(d.clientes); if (d.pendientes) setPendientes(d.pendientes)
      setSeleccion(actual => actual ? d.clientes.find((c: Cliente) => c.id === actual.id) || null : null)
    }).catch(e => { if (vigente) setError(mensajeError(e)) }).finally(() => { if (vigente) setCargando(false) })
    return () => { vigente = false }
  }, [tab])
  useEffect(() => {
    const actualizar = () => { void cargar().then(lista => setSeleccion(c => c ? lista.find(x => x.id === c.id) || c : null)).catch(e => setError(mensajeError(e))) }
    window.addEventListener('fit-planes-updated', actualizar)
    return () => window.removeEventListener('fit-planes-updated', actualizar)
  }, [])
  async function guardar(e: React.FormEvent) {
    e.preventDefault(); if (!form) return
    setOcupado(true); setError('')
    try {
      const d = await fitApi('clientes', form.id ? 'PATCH' : 'POST', { ...form, password: form.password || undefined })
      const lista = await cargar(); setSeleccion(lista.find(c => c.id === d.id) || null); setForm(null); setTab('Resumen'); window.dispatchEvent(new Event('fit-planes-updated'))
    } catch (e) { setError(mensajeError(e)) } finally { setOcupado(false) }
  }
  return <>
    <div className="fit-header"><h1>Clientes</h1><button className="fit-primary" onClick={() => { setForm({ ...vacio }); setError('') }}>+ Nuevo cliente</button></div>
    {error && <p role="alert" className="fit-error">{error}</p>}
    {(() => {
      const activos = clientes.filter(c => c.activo)
      const inact = activos.filter(porInactividad), rend = activos.filter(porRendimiento), desc = activos.filter(porDescarga)
      const contactar = activos.filter(c => porInactividad(c) || porRendimiento(c) || porDescarga(c))
      const libres = capacidad ? capacidad - activos.length : null
      const abrirPendiente = (p: Pendiente) => { const c = clientes.find(x => x.id === p.cliente_id); if (c) { setSeleccion(c); setForm(null); setAbrirEval(p.id); setTab('Evaluaciones') } }
      const listaPendientes = (ps: Pendiente[]) => <ul className="fit-pendientes">{ps.map(p => <li key={p.id}><button onClick={() => abrirPendiente(p)}>{p.nombre} · {fechaCorta(p.fecha)}</button></li>)}</ul>
      return <details className="fit-card fit-workload"><summary>Mi carga de trabajo · {activos.length} clientes activos{capacidad ? ` de ${capacidad}` : ''}{pendientes.semana.length ? ` · ${pendientes.semana.length} evaluaciones por revisar` : ''}</summary><div className="fit-stats">
      <div><strong>{activos.length}{capacidad ? ` / ${capacidad}` : ''}</strong><p>Clientes activos / capacidad máxima</p>
        {capacidad === undefined ? <small>Cargando…</small> : capacidad === null ? <small>Capacidad sin configurar.</small>
          : libres! >= 0 ? <small className="fit-done">{libres} {libres === 1 ? 'lugar disponible' : 'lugares disponibles'}</small>
          : <small className="fit-banda-alto">Excedida por {-libres!} {libres === -1 ? 'cliente' : 'clientes'}</small>}
        <form className="fit-form fit-capacidad" onSubmit={e => { e.preventDefault(); void guardarCapacidad(capacidadInput.trim() === '' ? null : Number(capacidadInput)) }}>
          <label>Capacidad máxima<input type="number" inputMode="numeric" min={1} max={10000} step={1} placeholder="Sin configurar" value={capacidadInput} onChange={e => setCapacidadInput(e.target.value)} /></label>
          <div className="fit-actions"><button className="fit-primary" disabled={capacidad === undefined}>Guardar</button>{capacidad !== null && capacidad !== undefined && <button type="button" onClick={() => void guardarCapacidad(null)}>Quitar</button>}</div>
        </form>
        {capacidadMsg && <small role="status">{capacidadMsg}</small>}
        <small>Es un dato de planificación: no impide sumar clientes. Se guarda en tu cuenta.</small></div>
      <div><strong>{contactar.length}</strong><p>Clientes para contactar</p>
        <small>{inact.length} por inactividad o cumplimiento · {rend.length} por caída de rendimiento · {desc.length} para descargar</small>
        <div className="fit-actions"><button onClick={() => setEstado('atencion')}>Ver seguimiento</button>{!!rend.length && <button onClick={() => setEstado('rendimiento')}>Ver caídas</button>}{!!desc.length && <button onClick={() => setEstado('descarga')}>Ver descargas</button>}</div></div>
      <div><strong>{pendientes.disponible ? pendientes.semana.length : '—'}</strong><p>Evaluaciones pendientes de revisar esta semana</p>
        {!pendientes.disponible ? <small>Se activa al ejecutar las migraciones de Fitness.</small> : <>
          {pendientes.semana.length ? listaPendientes(pendientes.semana) : <small>Nada pendiente de esta semana.</small>}
          {!!pendientes.anteriores.length && <><small className="fit-banda-bajo">{pendientes.anteriores.length} de semanas anteriores siguen pendientes</small>{listaPendientes(pendientes.anteriores)}</>}
          <button onClick={() => setEstado('revision')}>Ver clientes</button></>}</div>
      <div><strong>{activos.filter(c => !c.ultima_evaluacion).length}</strong><p>Sin evaluación inicial</p><button onClick={() => setEstado('evaluacion')}>Ver clientes</button></div>
    </div></details>
    })()}
    <div className="fit-clients-layout">
      <aside className="fit-card"><label className="fit-form">Buscar cliente<input type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Nombre u objetivo" /></label>
        <label className="fit-form">Estado<select value={estado} onChange={e => setEstado(e.target.value)}><option value="todos">Todos</option><option value="atencion">Necesitan seguimiento</option><option value="rendimiento">Caída de rendimiento</option><option value="descarga">Toca descarga</option><option value="revision">Evaluaciones por revisar</option><option value="evaluacion">Sin evaluación inicial</option>{Object.entries(etiquetasActividad).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        {cargando && <p>Cargando clientes…</p>}{!cargando && !clientes.length && <p>Creá tu primer cliente para empezar a acompañarlo.</p>}
        <div className="fit-client-list">{clientes.filter(c => (estado === 'todos' || (c.activo && (estado === 'evaluacion' ? !c.ultima_evaluacion : estado === 'atencion' ? porInactividad(c) || porRendimiento(c) || porDescarga(c) : estado === 'rendimiento' ? porRendimiento(c) : estado === 'descarga' ? porDescarga(c) : estado === 'revision' ? !!c.evaluaciones_pendientes : estadoActividad(c) === estado))) && `${c.nombre} ${c.objetivo}`.toLowerCase().includes(busqueda.toLowerCase())).map(c => <button key={c.id} aria-pressed={seleccion?.id === c.id} onClick={() => { setSeleccion(c); setForm(null); setAbrirEval(null); setTab('Resumen') }}>
          {c.foto_url ? <img className="fit-avatar" src={c.foto_url} alt="" /> : <span className="fit-avatar">{c.nombre.slice(0, 1)}</span>}
          <span><strong>{c.nombre}</strong><small>{c.objetivo || 'Sin objetivo cargado'}{!c.activo && ' · Inactivo'}</small>{c.activo && <small className={`fit-status fit-status-${estadoActividad(c)}`}>● {etiquetasActividad[estadoActividad(c)]}</small>}
            {c.activo && readiness.checkins[c.id] && (() => { const k = readiness.checkins[c.id], col = COLOR_SEMAFORO[semaforo(k.puntaje)]
              return <small className="fit-status" style={{ color: col }} title={`Check-in del ${k.fecha}`}><span className="fit-semaforo" style={{ background: col, boxShadow: `0 0 8px ${col}` }} /> Readiness {k.puntaje}{k.fecha !== todayLocal() ? ' (días atrás)' : ''}</small> })()}
            {c.activo && readiness.alertas[c.id]?.length > 0 && <small className="fit-status fit-status-descarga" title={readiness.alertas[c.id].map((a: any) => `${a.label}: ${a.motivo}`).join(' · ')}>🩹 {readiness.alertas[c.id][0].label}</small>}
            {c.activo && porRendimiento(c) && <small className="fit-status fit-status-rendimiento" title={c.rendimiento?.motivo || ''}>▼ Caída de rendimiento</small>}
            {c.activo && porDescarga(c) && <small className="fit-status fit-status-descarga" title={c.descarga?.motivo || ''}>⚠ Toca descarga</small>}
            {c.activo && !!c.evaluaciones_pendientes && <small className="fit-status fit-status-revision">📋 {c.evaluaciones_pendientes} {c.evaluaciones_pendientes === 1 ? 'evaluación' : 'evaluaciones'} por revisar</small>}</span>
        </button>)}</div>
      </aside>
      <div>
        {form ? <section className="fit-card"><h2>{form.id ? 'Editar cliente' : 'Nuevo cliente'}</h2><form onSubmit={guardar} className="fit-form"><fieldset className="fit-form" disabled={ocupado}>
          <label>Nombre<input placeholder="Ej.: Martina López" required maxLength={100} value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} /></label>
          <label>Usuario<input placeholder="Ej.: martina.lopez" required minLength={3} maxLength={50} autoCapitalize="none" value={form.usuario} onChange={e => setForm({ ...form, usuario: e.target.value })} /></label>
          <label>{form.id ? 'Nueva contraseña (opcional)' : 'Contraseña inicial'}<input placeholder="Mínimo 8 caracteres" type="password" autoComplete="new-password" required={!form.id} minLength={8} maxLength={72} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></label>
          <label>Fecha de nacimiento<input type="date" required value={form.fecha_nac} onChange={e => setForm({ ...form, fecha_nac: e.target.value })} /></label>
          <label>Deporte<input list="fit-deportes" maxLength={100} value={form.deporte || ''} onChange={e => setForm({ ...form, deporte: e.target.value })} placeholder="Elegí o escribí un deporte" /><datalist id="fit-deportes">{['Fútbol', 'Básquet', 'Rugby', 'Hockey', 'Tenis', 'Vóley', 'Natación', 'Atletismo', 'Ciclismo', 'Gimnasio'].map(d => <option key={d} value={d} />)}</datalist></label>
          <label>Club<input maxLength={150} value={form.club || ''} onChange={e => setForm({ ...form, club: e.target.value })} /></label>
          <label>Imagen del club<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; setOcupado(true); try { const foto = await achicarImagen(f, 400); setForm(v => v ? { ...v, club_foto_url: foto } : v) } catch (err) { setError(mensajeError(err)) } finally { setOcupado(false) } }} /></label>
          {form.club_foto_url && <div><img className="fit-avatar" src={form.club_foto_url} alt="Club" /><button type="button" onClick={() => setForm({ ...form, club_foto_url: '' })}>Quitar imagen del club</button></div>}
          <label>Sexo<input placeholder="Ej.: Femenino" maxLength={30} value={form.sexo} onChange={e => setForm({ ...form, sexo: e.target.value })} /></label>
          <label>Objetivo<textarea placeholder="Ej.: Bajar 5 kg y correr 10 km en marzo" maxLength={2000} value={form.objetivo} onChange={e => setForm({ ...form, objetivo: e.target.value })} /></label>
          <label>Teléfono<input placeholder="Ej.: +54 9 11 5555-5555" type="tel" maxLength={40} value={form.telefono} onChange={e => setForm({ ...form, telefono: e.target.value })} /></label>
          <label>Foto<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e => { const f = e.target.files?.[0]; if (f) try { const foto = await achicarImagen(f, 600); setForm(v => v ? { ...v, foto_url: foto } : v) } catch (e) { setError(mensajeError(e)) } }} /></label>
          {form.foto_url && <img className="fit-avatar" src={form.foto_url} alt="Foto del cliente" />}
          <label>Notas privadas (solo vos)<textarea placeholder="Lo que quieras recordar de este cliente: solo lo ves vos" maxLength={10000} value={form.notas_privadas} onChange={e => setForm({ ...form, notas_privadas: e.target.value })} /></label>
          {!!form.id && <label><input type="checkbox" checked={form.activo} onChange={e => setForm({ ...form, activo: e.target.checked })} /> Cliente activo</label>}
          <div className="fit-actions"><button className="fit-primary">{ocupado ? 'Guardando…' : 'Guardar cliente'}</button><button type="button" onClick={() => setForm(null)}>Cancelar</button></div>
        </fieldset></form></section>
        : seleccion ? <><button type="button" className="fx-sc-volver" onClick={() => { setSeleccion(null); setTab('Resumen') }}>← La semana de todos</button>
          <header className="fit-header"><h2>{seleccion.nombre}</h2><button onClick={() => setForm({ ...seleccion, plan_meses: seleccion.plan_meses || 0, plan_inicio: seleccion.plan_inicio || '', plan_vence: seleccion.plan_vence || '', password: '', foto_url: seleccion.foto_url || '', telefono: seleccion.telefono || '' })}>Editar / contraseña</button></header>
          <p>{seleccion.club_foto_url && <img className="fit-avatar" src={seleccion.club_foto_url} alt={seleccion.club || 'Club'} />}{[seleccion.deporte, seleccion.club].filter(Boolean).join(' · ')}</p>
          <nav className="fit-tabs" aria-label="Ficha del cliente">{['Resumen', 'Bienestar', 'Programa', 'Calendario', 'Carga', 'Evaluaciones', 'Progreso', 'Nutrición', 'Hábitos', 'Chat', 'Anamnesis'].map(t => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</nav>
          {tab === 'Chat' && seleccion.activo && <ChatFit key={seleccion.id} clienteId={seleccion.id} />}
          {tab === 'Hábitos' && seleccion.activo && <HabitosPanel key={seleccion.id} clienteId={seleccion.id} />}
          {(tab === 'Chat' || tab === 'Hábitos') && seleccion.activo ? null : tab === 'Bienestar' && seleccion.activo ? <BienestarProfe key={seleccion.id} clienteId={seleccion.id} /> : tab === 'Programa' && seleccion.activo ? <ProgramaCliente key={seleccion.id} clienteId={seleccion.id} /> : tab === 'Calendario' && seleccion.activo ? <CalendarioFitPanel key={seleccion.id} clienteId={seleccion.id} /> : tab === 'Progreso' && seleccion.activo ? <ProgresoPanel key={seleccion.id} clienteId={seleccion.id} /> : tab === 'Carga' && seleccion.activo ? <CargaPanel key={seleccion.id} clienteId={seleccion.id} /> : tab === 'Nutrición' && seleccion.activo ? <NutricionProfe key={seleccion.id} clienteId={seleccion.id} /> : tab === 'Evaluaciones' && seleccion.activo ? <EvaluacionesFit key={seleccion.id} clienteId={seleccion.id} editable abrirId={abrirEval} onRevision={() => void cargar()} /> : tab === 'Anamnesis' && seleccion.activo ? <AnamnesisForm key={seleccion.id} clienteId={seleccion.id} /> : <section className="fit-card"><h3>{seleccion.objetivo || 'Objetivo pendiente'}</h3><p>{edadEn(seleccion.fecha_nac, new Date().toISOString().slice(0, 10)) ?? '—'} años · {seleccion.activo ? 'Activo' : 'Inactivo'}</p><p>{seleccion.telefono}</p><div className="fit-stats"><div><strong>{cumplimiento(seleccion) === null ? 'Sin sesiones' : cumplimiento(seleccion) + '%'}</strong><p>Cumplimiento en los últimos 7 días · {seleccion.hechas}/{seleccion.previstas}</p></div><div><strong>{seleccion.ultima_actividad || 'Sin registros'}</strong><p>Último entrenamiento completado</p></div></div><DescargaCliente d={seleccion.descarga} /><RendimientoCliente r={seleccion.rendimiento} />{seleccion.activo && <InformeEvolucion key={seleccion.id} cliente={seleccion} />}{!!seleccion.evaluaciones_pendientes && <p className="fit-aviso">📋 {seleccion.evaluaciones_pendientes} {seleccion.evaluaciones_pendientes === 1 ? 'evaluación pendiente' : 'evaluaciones pendientes'} de revisar. <button onClick={() => setTab('Evaluaciones')}>Revisar</button></p>}<h3>Lesiones y restricciones informadas</h3><p className="fit-prewrap">{[seleccion.lesiones, seleccion.condiciones].filter(Boolean).join(' · ') || 'Sin información cargada'}</p>{seleccion.activo && <div className="fit-actions"><button className="fit-primary" onClick={() => setTab('Calendario')}>Modificar rutina</button><button onClick={() => setTab('Chat')}>Enviar mensaje</button><button onClick={() => setTab('Evaluaciones')}>Ver evaluaciones</button></div>}<h3>Notas privadas</h3><p className="fit-prewrap">{seleccion.notas_privadas || 'Sin notas'}</p></section>}
        </> : <SemanaClientes clientes={clientes} onAbrir={(c, t) => { setSeleccion(c); setForm(null); setAbrirEval(null); setTab(t || 'Resumen') }} />}
      </div>
    </div>
  </>
}

// Rendimiento en la ficha: el motivo y los datos que lo originaron, o por qué no hay comparación.
function RendimientoCliente({ r }: { r?: Rendimiento }) {
  const c = CRITERIO_RENDIMIENTO
  const criterio = `Compara el 1RM estimado de cada ejercicio: sus ${c.recientes} últimas sesiones (la última en los últimos ${c.diasReciente} días) contra ${c.baseMin} a ${c.baseMax} anteriores. Alerta si cae ${c.umbral * 100}% o más en las dos recientes, en al menos ${c.ejerciciosMin} ejercicios y más de la mitad de los comparables. No cuenta pausas de más de ${c.pausaMax} días ni descargas que bajaste vos.`
  if (!r || r.estado === 'sin_datos') return <><h3>Rendimiento</h3><p className="fit-nota">Todavía no hay registros suficientes para comparar el mismo ejercicio. {criterio}</p></>
  return <><h3>Rendimiento</h3>
    {r.estado === 'caida' ? <p className="fit-aviso">▼ {r.motivo}.</p> : <p className="fit-done">Sin caída en {r.comparables} {r.comparables === 1 ? 'ejercicio comparable' : 'ejercicios comparables'}.</p>}
    <div className="fit-scroll"><table className="fit-table"><thead><tr><th>Ejercicio</th><th>1RM est. base</th><th>Últimas 2</th><th>Cambio</th><th>Sesiones</th><th>Período</th></tr></thead><tbody>
      {r.ejercicios.map(e => <tr key={e.ejercicio_id}><td>{e.ejercicio}</td><td>{e.base} kg</td><td>{e.reciente} kg</td>
        <td className={e.cae ? 'fit-baja' : e.cambio_pct > 0 ? 'fit-sube' : ''}>{e.cambio_pct > 0 ? '+' : ''}{e.cambio_pct}%</td>
        <td>{e.sesiones_base} + {e.sesiones_recientes}</td><td>{fechaCorta(e.desde)} – {fechaCorta(e.hasta)}</td></tr>)}
    </tbody></table></div>
    <p className="fit-nota">{criterio}</p></>
}

// Intensidad sostenida por ejercicio: las últimas semanas con su % del RM y el color de zona.
function DescargaCliente({ d }: { d?: Descarga }) {
  if (!d || d.estado === 'sin_datos') return null
  const conRacha = d.ejercicios.filter(e => e.racha >= 2)
  return <><h3>Intensidad respecto del RM</h3>
    {d.estado === 'descarga' ? <p className="fit-aviso">⚠ {d.motivo}</p>
      : <p className="fit-nota">Ningún ejercicio lleva {CRITERIO_DESCARGA.semanas} semanas seguidas al {CRITERIO_DESCARGA.umbral}% del RM o más.</p>}
    {!!conRacha.length && <div className="fit-scroll"><table className="fit-table"><thead><tr><th>Ejercicio</th><th>Semanas seguidas</th><th>Últimas semanas (% del RM)</th></tr></thead><tbody>
      {conRacha.map(e => <tr key={e.ejercicio_id}><td>{e.ejercicio}</td><td>{e.racha}</td><td className="fit-semanas-zona">{e.semanas.map(w => { const z = zonaIntensidad(w.pct)
        return <span key={w.lunes} className={`fit-zona-chip fit-zona-${z?.zona ?? 'liviana'}`} title={`Semana del ${fechaCorta(w.lunes)} · ${w.series} series · RM ${w.ref === 'test' ? 'del test' : 'estimado'}`}>{fechaCorta(w.lunes)}: {w.pct}%</span> })}</td></tr>)}
    </tbody></table></div>}
    <p className="fit-nota">Promedio semanal del % del RM en las series efectivas realizadas. El RM es el del último test o, si no hay, el mejor estimado de sus series con RIR cargado (sin RIR no hay contra qué medir). Saltos y lanzamientos no entran: no se trabajan contra un RM. Una semana sin ese ejercicio corta la racha.</p></>
}
