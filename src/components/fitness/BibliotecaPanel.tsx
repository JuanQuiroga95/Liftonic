'use client'
import { useEffect, useState } from 'react'
import { MUSCULOS, PATRONES, etiquetaPatron, nombreNormalizado } from '@/lib/fitness/validacion'
import { fitApi, mensajeError } from './api'
import { VideoEjercicio } from './SesionVista'
import { tipoArchivoEjercicio, archivoEjercicioValido, ERROR_ARCHIVO_EJERCICIO } from '@/lib/fitness/archivoEjercicio'

export type Ejercicio = { id: number; nombre: string; unilateral?: boolean; asistido?: boolean; grupo_muscular_principal: string; grupos_secundarios: string[]; patron: string; equipamiento: string; video_url: string; video_tipo: string; oculto: boolean; descripcion: string; objetivo?: string | null; profe_id: number | null }
const vacio: { id?: number; nombre: string; grupo_muscular_principal: string; grupos_secundarios: string[]; patron: string; equipamiento: string; unilateral: boolean; asistido: boolean; descripcion: string; objetivo: string; video_url: string; video_tipo: string } = { nombre: '', grupo_muscular_principal: 'Pecho', grupos_secundarios: [] as string[], patron: 'otro', equipamiento: '', unilateral: false, asistido: false, descripcion: '', objetivo: '', video_url: '', video_tipo: 'LINK' }
export default function BibliotecaPanel({ onElegir }: { onElegir?: (e: Ejercicio) => void }) {
  const [ejercicios, setEjercicios] = useState<Ejercicio[]>([])
  const [filtros, setFiltros] = useState({ texto: '', grupo: '', equipo: '', patron: '', ocultos: false })
  const [media, setMedia] = useState('todos')
  const [form, setForm] = useState<typeof vacio | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [archivoFallido, setArchivoFallido] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [aviso, setAviso] = useState('')
  const [visibles, setVisibles] = useState(24)
  useEffect(() => { setVisibles(24) }, [filtros, media])
  async function cargar() { const d = await fitApi('ejercicios'); setEjercicios(d.ejercicios) }
  useEffect(() => { cargar().catch(e => setError(mensajeError(e))).finally(() => setCargando(false)) }, [])
  async function video(file?: File) {
    if (!file || !form) return
    setOcupado(true); setError(''); setArchivoFallido(false)
    try {
      const contentType = tipoArchivoEjercicio(file)
      if (!archivoEjercicioValido(contentType, file.size)) throw new Error(ERROR_ARCHIVO_EJERCICIO)
      const d = await fitApi('videos/firmar', 'POST', { contentType, size: file.size })
      const r = await fetch(d.signedUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: file })
      if (!r.ok) throw new Error('No se pudo subir el archivo. Volvé a intentarlo; el ejercicio todavía no se guardó.')
      setForm(v => v ? { ...v, video_url: d.publicUrl, video_tipo: 'UPLOAD' } : v)
    } catch (e) { setArchivoFallido(true); setError(e instanceof TypeError ? 'No se pudo conectar con el almacenamiento. Revisá tu conexión y volvé a elegir el archivo. Si persiste, hay que revisar los permisos de subida del servidor.' : mensajeError(e)) } finally { setOcupado(false) }
  }
  async function guardar(e: React.FormEvent) {
    e.preventDefault(); if (ocupado || archivoFallido || !form) return
    setOcupado(true); setError('')
    try {
      const r = await fitApi('ejercicios', form?.id ? 'PUT' : 'POST', form)
      setAviso(r.copia ? 'Guardado como ejercicio tuyo: el original de la biblioteca base queda oculto solo para vos.' : form?.id ? 'Ejercicio actualizado.' : 'Ejercicio creado.')
      setForm(null); await cargar()
    } catch (e) { setError(mensajeError(e)) } finally { setOcupado(false) }
  }
  const editar = (e: Ejercicio) => { setAviso(''); setError(''); setArchivoFallido(false); setForm({ id: e.id, nombre: e.nombre, grupo_muscular_principal: e.grupo_muscular_principal || 'Pecho', grupos_secundarios: e.grupos_secundarios || [], patron: e.patron || 'otro', equipamiento: e.equipamiento || '', unilateral: !!e.unilateral, asistido: !!e.asistido, descripcion: e.descripcion || '', objetivo: e.objetivo || '', video_url: e.video_url || '', video_tipo: e.video_tipo || 'LINK' }); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  async function borrar(e: Ejercicio) {
    if (!window.confirm(`¿Borrar «${e.nombre}» de tu biblioteca?`)) return
    setError(''); setAviso('')
    try {
      const r = await fitApi('ejercicios', 'DELETE', { id: e.id })
      setAviso(r.enUso ? `«${e.nombre}» está en sesiones o plantillas, así que se ocultó en vez de borrarse. Lo recuperás con «Mostrar ocultos».` : r.oculto ? `«${e.nombre}» salió de tu biblioteca. Si lo necesitás, está en «Mostrar ocultos».` : `«${e.nombre}» borrado.`)
      await cargar()
    } catch (err) { setError(mensajeError(err)) }
  }
  const lista = ejercicios.filter(e => (media === 'todos' || (media === 'propios' ? !!e.profe_id : media === 'video' ? !!e.video_url : !e.video_url)) && (filtros.ocultos || !e.oculto) && nombreNormalizado(e.nombre).includes(nombreNormalizado(filtros.texto)) && (!filtros.grupo || e.grupo_muscular_principal === filtros.grupo) && (!filtros.equipo || e.equipamiento === filtros.equipo) && (!filtros.patron || e.patron === filtros.patron))
  return <section><div className="fit-header"><h2>Biblioteca de ejercicios</h2><button disabled={ocupado} onClick={() => { setAviso(''); setError(''); setArchivoFallido(false); setForm({ ...vacio }) }}>+ Crear ejercicio</button></div>
    {error && <p role="alert" className="fit-error">{error}</p>}{aviso && <p role="status" className="fit-done">{aviso}</p>}
    {form && <form className="fit-card fit-form" onSubmit={guardar}><h3>{form.id ? 'Editar ejercicio' : 'Ejercicio privado'}</h3><fieldset className="fit-form" disabled={ocupado}>
      <label>Nombre<input placeholder="Ej.: Sentadilla búlgara con mancuernas" required maxLength={200} value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} /></label>
      <label>Grupo principal<select value={form.grupo_muscular_principal} onChange={e => setForm({ ...form, grupo_muscular_principal: e.target.value })}>{MUSCULOS.map(m => <option key={m}>{m}</option>)}</select></label>
      <fieldset><legend>Grupos secundarios</legend><div className="fit-checks">{MUSCULOS.filter(m => m !== form.grupo_muscular_principal).map(m => <label key={m}><input type="checkbox" checked={form.grupos_secundarios.includes(m)} onChange={e => setForm({ ...form, grupos_secundarios: e.target.checked ? [...form.grupos_secundarios, m] : form.grupos_secundarios.filter(g => g !== m) })} />{m}</label>)}</div></fieldset>
      <label>Patrón<select value={form.patron} onChange={e => setForm({ ...form, patron: e.target.value })}>{PATRONES.map(m => <option key={m} value={m}>{etiquetaPatron(m)}</option>)}</select></label>
      <label>Equipamiento<input placeholder="Ej.: Mancuerna, banco" maxLength={100} value={form.equipamiento} onChange={e => setForm({ ...form, equipamiento: e.target.value })} /></label>
      <label><input type="checkbox" checked={form.unilateral} onChange={e => setForm({ ...form, unilateral: e.target.checked })} /> Unilateral</label>
      <label title="Dominadas o fondos con contrapeso: el alumno carga la ayuda y menos ayuda cuenta como progreso"><input type="checkbox" checked={form.asistido} onChange={e => setForm({ ...form, asistido: e.target.checked })} /> Asistido (se carga la ayuda)</label>
      <label>Objetivo (lo ve el cliente al lado de la foto)<textarea rows={2} placeholder="Qué se busca con el ejercicio. Si lo dejás vacío, lo escribe la IA al guardar." maxLength={300} value={form.objetivo} onChange={e => setForm({ ...form, objetivo: e.target.value })} /></label>
      <label>Descripción<textarea placeholder="Puntos técnicos clave, errores comunes, variantes…" maxLength={5000} value={form.descripcion} onChange={e => setForm({ ...form, descripcion: e.target.value })} /></label>
      <label>Link de YouTube o Instagram<input placeholder="https://youtube.com/…" type="url" value={form.video_tipo === 'LINK' ? form.video_url : ''} onChange={e => { setArchivoFallido(false); setError(''); setForm({ ...form, video_url: e.target.value, video_tipo: 'LINK' }) }} /></label>
      <label>O subir video o GIF (hasta 200 MB)<input type="file" accept="video/mp4,video/webm,video/quicktime,image/gif,.mp4,.webm,.mov,.gif" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; void video(file) }} /></label>
      {archivoFallido && <div role="alert" className="fit-error"><p>El archivo no se subió. {error}</p><p>Elegilo de nuevo o <button type="button" onClick={() => { setArchivoFallido(false); setError('') }}>descartá este intento</button> antes de guardar.</p></div>}
      {form.video_tipo === 'UPLOAD' && form.video_url && !archivoFallido && <p>Archivo adjunto. Guardá los cambios para conservarlo en el ejercicio.</p>}
      {form.video_url && <VideoEjercicio url={form.video_url} tipo={form.video_tipo} nombre={form.nombre} />}
      <div className="fit-actions"><button className="fit-primary" disabled={archivoFallido}>{ocupado ? 'Procesando…' : form.id ? 'Guardar cambios' : 'Guardar ejercicio'}</button><button type="button" onClick={() => setForm(null)}>Cancelar</button></div>
    </fieldset></form>}
    <div className="fit-filters fit-form"><label>Buscar<input placeholder="Buscar por nombre…" type="search" value={filtros.texto} onChange={e => setFiltros({ ...filtros, texto: e.target.value })} /></label>
      <label>Grupo<select value={filtros.grupo} onChange={e => setFiltros({ ...filtros, grupo: e.target.value })}><option value="">Todos</option>{MUSCULOS.map(m => <option key={m}>{m}</option>)}</select></label>
      <label>Equipamiento<select value={filtros.equipo} onChange={e => setFiltros({ ...filtros, equipo: e.target.value })}><option value="">Todos</option>{Array.from(new Set(ejercicios.map(e => e.equipamiento).filter(Boolean))).map(m => <option key={m}>{m}</option>)}</select></label>
      <label>Patrón<select value={filtros.patron} onChange={e => setFiltros({ ...filtros, patron: e.target.value })}><option value="">Todos</option>{PATRONES.map(m => <option key={m} value={m}>{etiquetaPatron(m)}</option>)}</select></label>
      <label>Contenido<select value={media} onChange={e => setMedia(e.target.value)}><option value="todos">Todos</option><option value="propios">Mis ejercicios</option><option value="video">Con video</option><option value="sin-video">Sin video</option></select></label>
      <label><input type="checkbox" checked={filtros.ocultos} onChange={e => setFiltros({ ...filtros, ocultos: e.target.checked })} /> Mostrar ocultos</label>
    </div>
    {cargando ? <p>Cargando biblioteca…</p> : !lista.length && <p>No hay ejercicios con estos filtros. Podés crear uno propio.</p>}
    <div className="fit-exercise-grid">{lista.slice(0, visibles).map(e => <article className="fit-card" key={e.id}><h3>{e.nombre}</h3><p>{e.grupo_muscular_principal || 'Grupo pendiente de revisión'} · {e.equipamiento || 'Sin equipamiento indicado'}</p>{e.objetivo && <p className="fit-objetivo-ej"><strong>🎯 Qué buscamos</strong>{e.objetivo}</p>}<p>{e.descripcion}</p>
      <VideoEjercicio url={e.video_url} tipo={e.video_tipo} nombre={e.nombre} />
      <div className="fit-card-acciones">{onElegir && <button className="fit-primary" onClick={() => onElegir(e)}>Agregar</button>}
        {e.oculto ? <button onClick={async () => { try { await fitApi('ejercicios', 'PATCH', { id: e.id, oculto: false }); await cargar() } catch (e) { setError(mensajeError(e)) } }}>Restaurar</button>
          : <><button disabled={ocupado} onClick={() => editar(e)}>Editar</button><button disabled={ocupado} className="fit-peligro" onClick={() => void borrar(e)}>Borrar</button></>}</div>
    </article>)}</div>
    {visibles < lista.length && <button type="button" onClick={() => setVisibles(v => v + 24)}>Mostrar más ({lista.length - visibles} restantes)</button>}
  </section>
}
