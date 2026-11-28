'use client'
import { useEffect, useState } from 'react'
import { CAMPOS_ANAMNESIS } from '@/lib/fitness/anamnesis'
import { fitApi, mensajeError } from './api'

export default function AnamnesisForm({ clienteId }: { clienteId?: number }) {
  const [paso, setPaso] = useState(1)
  const [datos, setDatos] = useState<Record<string, any>>({})
  const [historial, setHistorial] = useState<any[]>([])
  const [error, setError] = useState('')
  const [estado, setEstado] = useState('')
  const [ocupado, setOcupado] = useState(true)
  const path = `anamnesis${clienteId ? `?cliente_id=${clienteId}` : ''}`
  useEffect(() => {
    let vigente = true
    setOcupado(true); setError('')
    fitApi(path).then(d => { if (vigente) { setHistorial(d.historial); setDatos(d.historial.find((x: any) => x.is_active)?.datos || {}) } })
      .catch(e => { if (vigente) setError(mensajeError(e)) }).finally(() => { if (vigente) setOcupado(false) })
    return () => { vigente = false }
  }, [path])
  async function guardar(e: React.FormEvent) {
    e.preventDefault(); setOcupado(true); setError(''); setEstado('')
    try {
      await fitApi('anamnesis', 'POST', { cliente_id: clienteId, datos })
      const d = await fitApi(path); setHistorial(d.historial); setEstado('Anamnesis guardada. Las versiones anteriores siguen en el historial.')
    } catch (e) { setError(mensajeError(e)) } finally { setOcupado(false) }
  }
  return <section className="fit-card"><h2>Anamnesis</h2><p>Conocer tu historia ayuda a tu profe a adaptar el entrenamiento.</p>
    {error && <p role="alert" className="fit-error">{error}</p>}{estado && <p role="status">{estado}</p>}
    <p>Paso {paso} de 4 · {['Salud e historia deportiva', 'Objetivos', 'Hábitos y datos físicos', 'Preferencias'][paso - 1]}</p>
    <form className="fit-form" onSubmit={guardar}>
      <fieldset disabled={ocupado} className="fit-form">
        {CAMPOS_ANAMNESIS.filter(c => c[3] === paso).map(([key, label, tipo]) => <label key={key}>{label}
          {tipo === 'checkbox' ? <input type="checkbox" checked={!!datos[key]} onChange={e => setDatos({ ...datos, [key]: e.target.checked })} />
            : tipo === 'number' ? <input type="number" step="any" min="0" value={datos[key] ?? ''} onChange={e => setDatos({ ...datos, [key]: e.target.value === '' ? null : Number(e.target.value) })} />
            : <textarea maxLength={5000} rows={3} value={datos[key] || ''} onChange={e => setDatos({ ...datos, [key]: e.target.value })} />}
        </label>)}
        <div className="fit-actions"><button type="button" disabled={paso === 1} onClick={() => setPaso(paso - 1)}>Anterior</button>
          {paso < 4 ? <button type="button" onClick={() => setPaso(paso + 1)}>Siguiente</button> : <button className="fit-primary">Guardar anamnesis</button>}
        </div>
      </fieldset>
    </form>
    <details className="fit-history"><summary>Historial ({historial.length})</summary>{historial.map(h => <details key={h.id}><summary>{new Date(h.created_at).toLocaleString('es-AR')} {h.is_active ? '· Actual' : ''}</summary>
      <dl>{CAMPOS_ANAMNESIS.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{typeof h.datos[key] === 'boolean' ? h.datos[key] ? 'Sí' : 'No' : h.datos[key] ?? 'Sin dato'}</dd></div>)}</dl>
    </details>)}</details>
  </section>
}
