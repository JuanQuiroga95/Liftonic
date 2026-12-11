'use client'
import { useEffect, useState } from 'react'
import { todayLocal, parseLocalDate } from '@/lib/localDate'
import { formatoKg } from '@/lib/fitness/entreno'
import { textoRecord, type Medalla, type RecordEvento } from '@/lib/fitness/logros'
import { fitApi, mensajeError } from './api'
import EvaluacionesFit from './EvaluacionesFit'
import { BarrasSemana, TarjetaRango } from './Rango'

import ImportarHistorial from './ImportarHistorial'
import MapaMuscular from './MapaMuscular'

type Progreso = { grupos?: Record<string, number>; racha: number; rachaMaxima: number; diasTotal: number; diasMes: number; adherencia: number | null; kgTotal: number; kgSemana: number; equivalencia: string | null; records: RecordEvento[]; medallas: Medalla[]; xp?: number; semana: { dias: number; kg: number; records: number; porDia?: number[] } }
const fechaCorta = (f: string) => parseLocalDate(f).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })

// Imagen 1080×1920 (formato historia) dibujada en canvas: no depende de ningún servicio externo.
async function tarjetaSemana(p: Progreso, nombre?: string): Promise<Blob> {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920
  const g = c.getContext('2d')!
  const fondo = g.createLinearGradient(0, 0, 0, 1920); fondo.addColorStop(0, '#1b1b1b'); fondo.addColorStop(1, '#0a0a0a')
  g.fillStyle = fondo; g.fillRect(0, 0, 1080, 1920)
  g.fillStyle = '#ff7a1a'; g.fillRect(0, 0, 1080, 16)
  g.textAlign = 'center'; g.fillStyle = '#ff9d4d'; g.font = '600 48px system-ui, sans-serif'; g.fillText('MI SEMANA', 540, 260)
  if (nombre) { g.fillStyle = '#bbbbbb'; g.font = '40px system-ui, sans-serif'; g.fillText(nombre, 540, 330) }
  const dato = (valor: string, etiqueta: string, y: number) => {
    g.fillStyle = '#ffffff'; g.font = '800 170px system-ui, sans-serif'; g.fillText(valor, 540, y)
    g.fillStyle = '#bbbbbb'; g.font = '44px system-ui, sans-serif'; g.fillText(etiqueta, 540, y + 70)
  }
  dato(String(p.semana.dias), p.semana.dias === 1 ? 'día entrenado' : 'días entrenados', 620)
  dato(`${formatoKg(p.semana.kg)}`, 'kg de volumen acumulado', 960)
  dato(`🔥 ${p.racha}`, p.racha === 1 ? 'semana de racha' : 'semanas de racha', 1300)
  if (p.semana.records) { g.fillStyle = '#ff7a1a'; g.font = '700 56px system-ui, sans-serif'; g.fillText(`🏆 ${p.semana.records} ${p.semana.records === 1 ? 'récord nuevo' : 'récords nuevos'}`, 540, 1560) }
  g.fillStyle = '#ff7a1a'; g.font = '700 52px system-ui, sans-serif'; g.fillText('Liftonic', 540, 1800)
  return new Promise((ok, mal) => c.toBlob(b => b ? ok(b) : mal(new Error('No se pudo crear la imagen.')), 'image/png'))
}

export default function ProgresoPanel({ clienteId, nombre }: { clienteId?: number; nombre?: string }) {
  const [revision, setRevision] = useState(0)
  const importar = <ImportarHistorial clienteId={clienteId} onImportar={() => setRevision(n => n+1)} />
  const [p, setP] = useState<Progreso | null>(null)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  useEffect(() => { fitApi(`progreso?hoy=${todayLocal()}${clienteId ? `&cliente_id=${clienteId}` : ''}`).then(setP).catch(e => setError(mensajeError(e))) }, [clienteId, revision])
  async function compartir() {
    if (!p) return
    try {
      const blob = await tarjetaSemana(p, nombre)
      const archivo = new File([blob], 'mi-semana.png', { type: 'image/png' })
      if (navigator.canShare?.({ files: [archivo] })) { await navigator.share({ files: [archivo], title: 'Mi semana de entrenamiento' }); return }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'mi-semana.png'; a.click(); URL.revokeObjectURL(a.href)
      setAviso('Imagen descargada. Subila a tus historias.')
    } catch (e) { if ((e as Error)?.name !== 'AbortError') setError(mensajeError(e)) }
  }
  if (error) return <p role="alert" className="fit-error">{error}</p>
  if (!p) return <p>Cargando progreso…</p>
  if (!p.diasTotal) return <section className="fit-card fit-empty"><p className="fit-symbol">📈</p><h2>Tu progreso arranca con la primera sesión</h2><p>Cuando termines un entrenamiento vas a ver acá tu racha, tus kilos y tus récords.</p>{importar}{!clienteId && <EvaluacionesFit />}</section>
  return <section className="fit-progreso">
    {/* El rango y la semana arriba de todo: es lo primero que se mira. */}
    {p.xp !== undefined && <TarjetaRango xp={p.xp} />}
    {p.semana.porDia && <BarrasSemana porDia={p.semana.porDia} total={p.semana.kg} />}
    <div className="fit-stats">
      <article className="fit-card fit-stat fit-stat-racha"><span>🔥 {p.racha}</span><small>{p.racha === 1 ? 'semana' : 'semanas'} de racha · mejor: {p.rachaMaxima}</small></article>
      <article className="fit-card fit-stat"><span>{p.diasTotal}</span><small>días entrenados · {p.diasMes} este mes</small></article>
      <article className="fit-card fit-stat"><span>{p.adherencia ?? '—'}{p.adherencia !== null && '%'}</span><small>cumplimiento últimos 28 días</small></article>
      <article className="fit-card fit-stat"><span>{formatoKg(p.kgTotal)} kg</span><small>volumen acumulado (peso × reps) · {formatoKg(p.kgSemana)} esta semana</small></article>
    </div>
    {!clienteId && <div className="fit-actions"><button className="fit-primary" onClick={compartir}>📸 Compartir mi semana</button>{aviso && <span role="status">{aviso}</span>}</div>}
    {p.grupos && Object.keys(p.grupos).length > 0 && <section className="fit-card"><h2>Rangos por grupo muscular</h2>
      <p>Cada serie de trabajo registrada suma 5 XP al grupo principal del ejercicio.</p>
      <MapaMuscular rangos volumen={new Map(Object.entries(p.grupos).map(([m, series]) => [m, { series, secundarias: 0, ejercicios: [] }]))} /></section>}
    {importar}
    <h2>Medallas</h2>
    {p.medallas.length ? <ul className="fit-medallas">{p.medallas.map(m => <li key={m.codigo} className="fit-card"><span aria-hidden>🥇</span><strong>{m.titulo}</strong><small>{fechaCorta(m.fecha)}</small></li>)}</ul> : <p>La primera llega con tu primera sesión completa.</p>}
    <h2>Marcas personales (PRs)</h2>
    {p.records.length ? <ol className="fit-timeline">{p.records.slice(0, 30).map((r, i) => <li key={i}><time>{fechaCorta(r.fecha)}</time><span>🏆 {textoRecord(r)}</span></li>)}</ol> : <p>Cuando superes una marca la vas a ver acá.</p>}
    {!clienteId && <EvaluacionesFit />}
  </section>
}
