'use client'
import { useState } from 'react'
import { fitApi, mensajeError } from './api'

export default function ImportarHistorial({ clienteId, onImportar }: { clienteId?: number; onImportar: () => void }) {
  const [archivo, setArchivo] = useState<File | null>(null)
  const [unidad, setUnidad] = useState('kg')
  const [previa, setPrevia] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [ocupado, setOcupado] = useState(false)
  async function importar() {
    if (!archivo) return
    setOcupado(true)
    try {
      if (archivo.size > 3000000) throw new Error('El archivo supera los 3 MB.')
      const d = await fitApi('importar' + (clienteId ? `?cliente_id=${clienteId}` : ''), 'POST', { csv: await archivo.text(), unidad, confirmar: previa })
      setMensaje(previa ? `${d.nuevas} sesiones importadas · ${d.sesiones-d.nuevas} ya estaban en tu historial.` : `${d.origen} · ${d.sesiones} sesiones · ${d.series} series.`)
      setPrevia(!previa)
      if (previa) onImportar()
    } catch (e) { setMensaje(mensajeError(e)) } finally { setOcupado(false) }
  }
  return <details className="fit-card"><summary>Importar historial de Hevy o Strong</summary>
    <fieldset className="fit-form" disabled={ocupado}>
      <label>Archivo CSV<input type="file" accept=".csv,text/csv" onChange={e => {setArchivo(e.target.files?.[0] || null);setPrevia(false);setMensaje('')}} /></label>
      <label>Unidad de Strong si el archivo no la especifica<select value={unidad} onChange={e => {setUnidad(e.target.value);setPrevia(false);setMensaje('')}}><option value="kg">Kilogramos</option><option value="lb">Libras</option></select></label>
      <button disabled={!archivo} onClick={importar}>{previa ? 'Confirmar importación' : 'Revisar archivo'}</button>
    </fieldset><p role="status">{mensaje}</p></details>
}
