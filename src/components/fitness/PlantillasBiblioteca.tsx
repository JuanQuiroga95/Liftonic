'use client'
import { useEffect, useState } from 'react'
import { todayLocal } from '@/lib/localDate'
import { fitApi, mensajeError } from './api'
import type { Cliente } from './ClientesPanel'
import CalendarioFitPanel from './CalendarioFitPanel'
import NutricionProfe from './NutricionProfe'
import SesionVista from './SesionVista'
import type { PlanSesion } from '@/lib/fitness/sesiones'

type Plantilla = { id: number; nombre: string; sesiones?: { dia: number; plan: PlanSesion }[]; datos?: Record<string, unknown> }
export default function PlantillasBiblioteca({ nutricion = false }: { nutricion?: boolean }) {
  const [plantillas, setPlantillas] = useState<Plantilla[]>([])
  const [clientes, setClientes] = useState<Cliente[]>([])
  const [cliente, setCliente] = useState('')
  const [fecha, setFecha] = useState(todayLocal)
  const [crear, setCrear] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  useEffect(() => {
    let vigente = true
    Promise.all([fitApi(nutricion ? 'nutricion/plantillas' : 'plantillas'), fitApi('clientes')])
      .then(([p, c]) => { if (vigente) { setPlantillas(p.plantillas); setClientes(c.clientes) } })
      .catch(e => { if (vigente) setError(mensajeError(e)) }).finally(() => { if (vigente) setCargando(false) })
    return () => { vigente = false }
  }, [nutricion, crear])
  async function aplicar(p: Plantilla) {
    setOcupado(true); setError(''); setAviso('')
    try {
      if (nutricion) await fitApi('nutricion/plan', 'POST', { ...p.datos, cliente_id: Number(cliente), desde: fecha, hasta: null })
      else await fitApi('plantillas', 'PUT', { id: p.id, cliente_ids: [Number(cliente)], fecha })
      setAviso(`«${p.nombre}» aplicada a ${clientes.find(c => c.id === Number(cliente))?.nombre} desde ${fecha}.`)
    } catch (e) { setError(mensajeError(e)) } finally { setOcupado(false) }
  }
  async function borrar(p: Plantilla) {
    if (!window.confirm(`¿Borrar la plantilla «${p.nombre}»? Las sesiones que ya asignaste con ella no se tocan.`)) return
    setOcupado(true); setError(''); setAviso('')
    try {
      await fitApi(nutricion ? 'nutricion/plantillas' : 'plantillas', 'DELETE', { id: p.id })
      setPlantillas(l => l.filter(x => x.id !== p.id)); setAviso(`Se borró «${p.nombre}».`)
    } catch (e) { setError(mensajeError(e)) } finally { setOcupado(false) }
  }
  if (crear) return <><button onClick={() => setCrear(false)}>← Volver a plantillas</button><p>Armá el plan y usá «Guardar como plantilla» para reutilizarlo.</p>{nutricion ? <NutricionProfe clienteId={Number(cliente)} /> : <CalendarioFitPanel clienteId={cliente ? Number(cliente) : undefined} />}</>
  return <section>
    <h2>{nutricion ? 'Planes nutricionales reutilizables' : 'Plantillas maestras de entrenamiento'}</h2>
    <p>{nutricion ? 'Guardá tus planes desde la ficha nutricional y aplicalos a otros clientes.' : 'Guardá sesiones, semanas o mesociclos desde el calendario. Cada asignación crea una copia independiente.'}</p>
    {error && <p role="alert" className="fit-error">{error}</p>}{aviso && <p role="status">{aviso}</p>}
    <fieldset className="fit-form" disabled={ocupado}><div className="fit-filters">
      <label>Cliente<select value={cliente} onChange={e => setCliente(e.target.value)}><option value="">Elegir cliente</option>{clientes.filter(c => c.activo).map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
      <label>Fecha de inicio<input type="date" required value={fecha} onChange={e => setFecha(e.target.value)} /></label>
    </div><button onClick={() => setCrear(true)} disabled={nutricion && !cliente}>+ Crear plantilla {nutricion ? 'nutricional' : 'desde el calendario'}</button>
    {cargando ? <p>Cargando plantillas…</p> : !plantillas.length && <p>Todavía no guardaste plantillas.</p>}
    <div className="fit-exercise-grid">{plantillas.map(p => <article className="fit-card" key={p.id}>
      <h3>{p.nombre}</h3><p>{p.sesiones ? `${p.sesiones.length} sesiones` : 'Plan nutricional'}</p>
      <details><summary>Ver contenido</summary>{p.sesiones ? p.sesiones.map((s, i) => <div key={i}><p>Día {s.dia + 1}</p><SesionVista plan={s.plan} /></div>) : <><p className="fit-prewrap">{String(p.datos?.guia || 'Sin guía adicional')}</p>{Array.isArray(p.datos?.comidas) && <ul>{p.datos.comidas.map((c: { titulo: string }, i) => <li key={i}>{c.titulo}</li>)}</ul>}</>}</details>
      <div className="fit-card-acciones"><button className="fit-primary" disabled={!cliente || !fecha || ocupado} onClick={() => void aplicar(p)}>{ocupado ? 'Aplicando…' : 'Asignar al cliente'}</button><button type="button" disabled={ocupado} onClick={() => void borrar(p)}>🗑 Borrar</button></div>
    </article>)}</div></fieldset>
  </section>
}
