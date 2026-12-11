'use client'
import { useCallback, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { diasCalendario, lunesDe, type SesionFitPlan } from '@/lib/fitness/sesiones'
import { addDays, todayLocal, diasEntreFechas } from '@/lib/localDate'
import { fitApi, mensajeError } from './api'
import type { Cliente } from './ClientesPanel'
import SesionConstructor from './SesionConstructor'
import Pausas from './Pausas'
import SesionVista from './SesionVista'

const CalendarioPanel = dynamic(() => import('./Calendar'), { loading: () => <p>Cargando calendario…</p> })
export default function CalendarioFitPanel({ clienteId, soloLectura = false, onEntrenar }: { clienteId?: number; soloLectura?: boolean; onEntrenar?: (id: number) => void }) {
  const [fecha, setFecha] = useState(todayLocal)
  const [vista, setVista] = useState<'mes' | 'semana'>('semana')
  const [sesiones, setSesiones] = useState<SesionFitPlan[]>([])
  const [clientes, setClientes] = useState<Cliente[]>([])
  const [filtro, setFiltro] = useState(clienteId || 0)
  const [seleccion, setSeleccion] = useState<SesionFitPlan | null>(null)
  const [editor, setEditor] = useState<{ fecha: string; inicial?: SesionFitPlan; copiar?: boolean } | null>(null)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [plantillas, setPlantillas] = useState<any[]>([])
  const [plantilla, setPlantilla] = useState('')
  const [nombrePlantilla, setNombrePlantilla] = useState('')
  const [semanas, setSemanas] = useState(1)
  const [destino, setDestino] = useState(addDays(lunesDe(todayLocal()),7))
  const [aplicarIds, setAplicarIds] = useState<number[]>(clienteId ? [clienteId] : [])
  const dias = diasCalendario(fecha, vista), desde = dias[0], hasta = dias.at(-1)!
  const cargar = useCallback(async () => {
    const d = await fitApi(`sesiones?desde=${desde}&hasta=${hasta}${filtro ? `&cliente_id=${filtro}` : ''}`); setSesiones(d.sesiones)
  }, [desde,hasta,filtro])
  useEffect(() => { cargar().catch(e => setError(mensajeError(e))) }, [cargar])
  useEffect(() => { if (!soloLectura) Promise.all([fitApi('clientes'),fitApi('plantillas')]).then(([c,p]) => { setClientes(c.clientes);setPlantillas(p.plantillas) }).catch(e => setError(mensajeError(e))) }, [soloLectura])
  async function accion(f: () => Promise<void>) { setOcupado(true);setError('');setMensaje('');try { await f(); await cargar() } catch(e){setError(mensajeError(e))}finally{setOcupado(false)} }
  async function abrir(id: number) { await accion(async () => { const d=await fitApi(`sesiones?id=${id}`);setSeleccion(d.sesion) }) }
  async function borrar(rutina: boolean) {
    if (!seleccion) return
    const texto = rutina ? `¿Borrar «${seleccion.titulo}» y las ${seleccion.rutina_siguientes} sesiones siguientes de la rutina? Las que tu cliente ya hizo o empezó no se tocan.`
      : seleccion.estado === 'hecha' ? `«${seleccion.titulo}» ya la hizo tu cliente. Si la borrás, se pierde también lo que registró (kilos, repeticiones, RPE) y sale de su historial. ¿Borrarla igual?`
      : `¿Borrar la sesión «${seleccion.titulo}» del ${seleccion.fecha}?`
    if (!window.confirm(texto)) return
    await accion(async () => { const r=await fitApi('sesiones','DELETE',{id:seleccion.id,rutina});setSeleccion(null);setMensaje(r.borradas>1?`Se borraron ${r.borradas} sesiones.`:'Sesión borrada.') })
  }
  async function copiarSemana() {
    const lunes=lunesDe(fecha), domingo=addDays(lunes,6)
    await accion(async () => { const d=await fitApi(`sesiones?desde=${lunes}&hasta=${domingo}${filtro ? `&cliente_id=${filtro}`:''}`);if (!d.sesiones.length) throw new Error('No hay sesiones en esa semana.');await fitApi('sesiones/copiar','POST',{ids:d.sesiones.map((s:any)=>s.id),fecha_origen:lunes,fecha_destino:destino});setMensaje('Semana duplicada. Cada sesión se edita por separado.') })
  }
  async function guardarPlantilla() {
    await accion(async () => {
      if (!filtro) throw new Error('Elegí un cliente para guardar su semana o mesociclo.')
      const inicio=lunesDe(fecha), fin=addDays(inicio,semanas*7-1)
      const lista=await fitApi(`sesiones?desde=${inicio}&hasta=${fin}&cliente_id=${filtro}`)
      if (!lista.sesiones.length) throw new Error('No hay sesiones en ese período.')
      const planes=await Promise.all(lista.sesiones.map((s:any)=>fitApi(`sesiones?id=${s.id}`)))
      await fitApi('plantillas','POST',{nombre:nombrePlantilla,sesiones:planes.map(d=>({dia:diasEntreFechas(inicio,d.sesion.fecha),hora:d.sesion.hora?.slice(0,5)||null,plan:d.sesion}))})
      const p=await fitApi('plantillas');setPlantillas(p.plantillas);setNombrePlantilla('');setMensaje('Plantilla guardada.')
    })
  }
  if (editor) return <SesionConstructor inicial={editor.inicial} fechaInicial={editor.fecha} copiar={editor.copiar} clientes={clientes} clienteId={filtro || undefined} onCancelar={() => setEditor(null)} onGuardar={msg => {setEditor(null);setSeleccion(null);setError('');setMensaje(msg || 'Sesión guardada.');void cargar()}} />
  return <section>{error && <p role="alert" className="fit-error">{error}</p>}{mensaje && <p role="status">{mensaje}</p>}
    {!soloLectura && <div className="fit-header"><h1>Calendario individual</h1><button className="fit-primary" onClick={() => setEditor({fecha})}>+ Nueva sesión</button></div>}
    {!soloLectura && !clienteId && <label className="fit-form">Cliente<select value={filtro} onChange={e=>setFiltro(Number(e.target.value))}><option value={0}>Todos mis clientes</option>{clientes.filter(c=>c.activo).map(c=><option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>}
    {(soloLectura || filtro > 0) && <Pausas key={filtro} clienteId={filtro || undefined} />}
    <CalendarioPanel modo="individual" sujeto={clientes.find(c=>c.id===filtro)} fecha={fecha} vista={vista} sesiones={sesiones} onFecha={setFecha} onVista={setVista}
      onDia={dia=>{setFecha(dia);if(soloLectura)return;setEditor({fecha:dia})}} onSesion={id=>void abrir(id)}
      onMover={soloLectura ? undefined : (id,dia)=>{ const s=sesiones.find(s=>s.id===id);if(s)void accion(async()=>{await fitApi('sesiones','PATCH',{id,fecha:dia,version:s.version})}) }} />
    {seleccion && <div className="fit-session-detail"><div className="fit-actions"><button onClick={()=>setSeleccion(null)}>Cerrar detalle</button>
      {!soloLectura && <><button onClick={()=>setEditor({fecha:seleccion.fecha,inicial:seleccion,copiar:true})}>{seleccion.estado==='planificada'?'Copiar sesión':'Copiar sesión / guardar como plantilla'}</button>
        {seleccion.estado==='planificada' && <><button onClick={()=>setEditor({fecha:seleccion.fecha,inicial:seleccion})}>Editar / mover</button><button disabled={ocupado} onClick={()=>void accion(async()=>{await fitApi('sesiones','PATCH',{id:seleccion.id,version:seleccion.version,estado:'salteada'});setSeleccion(null)})}>Marcar salteada</button></>}
        <button disabled={ocupado} onClick={()=>borrar(false)}>Borrar sesión</button>
        {seleccion.estado!=='hecha' && !!seleccion.rutina_siguientes && <button disabled={ocupado} onClick={()=>borrar(true)}>Borrar esta y las {seleccion.rutina_siguientes} siguientes de la rutina</button>}
        {seleccion.estado==='salteada' && <button disabled={ocupado} onClick={()=>void accion(async()=>{await fitApi('sesiones','PATCH',{id:seleccion.id,version:seleccion.version,estado:'planificada'});setSeleccion(null)})}>Volver a planificada</button>}
      </>}{soloLectura && seleccion.estado==='planificada' && onEntrenar && <button className="fit-primary" onClick={()=>onEntrenar(seleccion.id)}>Empezar</button>}
    </div><SesionVista plan={seleccion} extras={(seleccion as any).extras} ultimas={(seleccion as any).ultimas} />{seleccion.estado==='hecha' && <p>Completada · RPE {seleccion.rpe_sesion} · {seleccion.duracion_real_min} min · {seleccion.comentario_cliente}</p>}</div>}
    {!soloLectura && <details className="fit-card fit-form" style={{marginTop:24}}><summary>Copiar semanas y usar plantillas</summary>
      <label>Fecha de destino<input type="date" value={destino} onChange={e=>setDestino(e.target.value)} /></label><div className="fit-actions"><button disabled={ocupado} onClick={copiarSemana}>Duplicar semana visible</button></div>
      <label>Nombre para guardar el período<input placeholder="Ej.: Mesociclo fuerza octubre" value={nombrePlantilla} onChange={e=>setNombrePlantilla(e.target.value)} /></label><label>Semanas desde el lunes visible<select value={semanas} onChange={e=>setSemanas(Number(e.target.value))}><option value={1}>Una semana</option><option value={4}>Mesociclo de 4 semanas</option></select></label><button disabled={ocupado||!nombrePlantilla} onClick={guardarPlantilla}>Guardar período como plantilla</button>
      <label>Plantilla<select value={plantilla} onChange={e=>setPlantilla(e.target.value)}><option value="">Elegir</option>{plantillas.map(p=><option key={p.id} value={p.id}>{p.nombre} · {p.sesiones.length} sesiones</option>)}</select></label>
      <fieldset><legend>Aplicar a clientes</legend><div className="fit-checks">{clientes.filter(c=>c.activo).map(c=><label key={c.id}><input type="checkbox" checked={aplicarIds.includes(c.id)} onChange={e=>setAplicarIds(e.target.checked?[...aplicarIds,c.id]:aplicarIds.filter(id=>id!==c.id))}/>{c.nombre}</label>)}</div></fieldset>
      <button disabled={ocupado||!plantilla||!aplicarIds.length} onClick={()=>void accion(async()=>{await fitApi('plantillas','PUT',{id:Number(plantilla),fecha:destino,cliente_ids:aplicarIds});setMensaje('Plantilla aplicada con copias independientes.')} )}>Aplicar desde la fecha de destino</button>
    </details>}
  </section>
}
