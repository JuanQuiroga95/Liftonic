'use client'
import { useEffect, useState } from 'react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { todayLocal, addDays, parseLocalDate } from '@/lib/localDate'
import { formatoKg } from '@/lib/fitness/entreno'
import type { FilaCuadro } from '@/lib/fitness/carga'
import { fitApi, mensajeError } from './api'

const corta = (f: string) => parseLocalDate(f).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })
const cambio = (c: number | null) => c === null ? '—' : `${c > 0 ? '+' : ''}${c}%`
const ejes = { stroke: '#8a8a8a', fontSize: 12, tickLine: false, axisLine: false }
const tip = { contentStyle: { background: '#1b1b1b', border: '1px solid #2a2a2a', borderRadius: 10, color: '#f5f5f5' }, cursor: { fill: 'rgba(255,122,26,.08)' } }

export default function CargaPanel({ clienteId }: { clienteId: number }) {
  const [semana, setSemana] = useState(todayLocal())
  const [d, setD] = useState<any>(null)
  const [error, setError] = useState('')
  const [ej, setEj] = useState<number | null>(null)
  useEffect(() => { setD(null); setError(''); let vigente = true; fitApi(`carga?cliente_id=${clienteId}&hoy=${todayLocal()}&semana=${semana}`).then(v => { if (vigente) setD(v) }).catch(e => { if (vigente) setError(mensajeError(e)) }); return () => { vigente = false } }, [clienteId, semana])
  if (error) return <p role="alert" className="fit-error">{error}</p>
  if (!d) return <p>Calculando carga…</p>
  const curva = d.rm1.find((e: any) => e.ejercicio_id === ej) || d.rm1[0]
  return <section className="fit-carga">
    <div className="fit-header"><div className="fit-actions"><button aria-label="Semana anterior" onClick={() => setSemana(addDays(d.lunes, -7))}>←</button>
      <strong>Semana del {corta(d.lunes)}</strong><button aria-label="Semana siguiente" disabled={addDays(d.lunes, 7) > todayLocal()} onClick={() => setSemana(addDays(d.lunes, 7))}>→</button></div></div>
    <div className="fit-stats">
      <article className="fit-card fit-stat"><span>{d.grupos.reduce((t: number, g: any) => t + g.series, 0)}</span><small>series de trabajo esta semana</small></article>
      <article className="fit-card fit-stat"><span>{formatoKg(d.grupos.reduce((t: number, g: any) => t + g.volumen, 0))} kg</span><small>volumen de trabajo · peso × repeticiones</small></article>
      <article className="fit-card fit-stat"><span>{d.sesiones}</span><small>sesiones completadas</small></article>
    </div>
    <h3>Volumen semanal por grupo muscular</h3>
    <p className="fit-nota">Cada serie de trabajo registrada suma 1 al grupo principal, independientemente del RIR. Las aproximaciones no cuentan. Ejemplo: 4 de press banca + 4 de aperturas = 8 de pectorales. La participación secundaria se informa aparte y no se suma al total.</p>
    {d.grupos.length ? <div className="fit-scroll"><table className="fit-table"><thead><tr><th>Grupo</th><th>Series directas</th><th>Semana anterior</th><th>Volumen (kg)</th><th>Participaciones secundarias</th></tr></thead><tbody>
      {d.grupos.map((g: any) => <tr key={g.grupo}><td>{g.grupo}</td><td>{g.series}</td><td>{d.grupos_prev.find((p: any) => p.grupo === g.grupo)?.series ?? 0}</td><td>{formatoKg(g.volumen)}</td><td>{g.secundarias}</td></tr>)}</tbody></table></div> : <p>Sin series de trabajo registradas esta semana.</p>}

    <h3>Cuadro por ejercicio</h3><p className="fit-nota">Detalle de todas las series registradas, incluidas las aproximaciones. El volumen suma peso × repeticiones; Kg máx es el mayor peso de una serie.</p>
    {d.cuadro.length ? <div className="fit-scroll"><table className="fit-table"><thead><tr><th>Ejercicio</th><th>Grupo</th><th>Series ef./tot.</th><th>Reps</th><th>Volumen (kg)</th><th>vs sem. ant.</th><th>Kg máx</th><th>1RM est.</th><th>%1RM medio</th><th>RIR medio</th><th>RPE</th></tr></thead><tbody>
      {d.cuadro.map((f: FilaCuadro) => <tr key={f.ejercicio_id}><td>{f.ejercicio}</td><td>{f.grupo}</td><td>{f.series_efectivas}/{f.series_totales}</td><td>{f.reps}</td><td>{formatoKg(f.tonelaje)} kg</td>
        <td className={f.cambio === null ? '' : f.cambio > 0 ? 'fit-sube' : 'fit-baja'}>{f.cambio === null ? '—' : `${f.cambio > 0 ? '▲' : '▼'} ${cambio(f.cambio)}`}</td>
        <td>{formatoKg(f.kg_max)}</td><td>{f.rm1 ? formatoKg(f.rm1) : '—'}</td><td>{f.pct_1rm ?? '—'}{f.pct_1rm !== null && '%'}</td><td>{f.rir_medio ?? '—'}</td><td>{f.rpe ?? '—'}</td></tr>)}</tbody></table></div> : <p>Sin series registradas esta semana.</p>}

    {!!d.rpe_ranking.length && <><h3>Lo que más le costó</h3><ol className="fit-series-summary">{d.rpe_ranking.map((r: any, i: number) => <li key={i}>{r.ejercicio} · RPE {r.rpe} <small>({corta(r.fecha)})</small></li>)}</ol></>}

    {curva && <><h3>Evolución del 1RM estimado</h3>
      <label className="fit-form">Ejercicio<select value={curva.ejercicio_id} onChange={e => setEj(Number(e.target.value))}>{d.rm1.map((e: any) => <option key={e.ejercicio_id} value={e.ejercicio_id}>{e.ejercicio}</option>)}</select></label>
      <div className="fit-chart" role="img" aria-label={`1RM estimado de ${curva.ejercicio}: ${curva.puntos.map((p: any) => `${corta(p.fecha)} ${p.rm1} kg`).join(', ')}`}>
        <ResponsiveContainer width="100%" height={220}><LineChart data={curva.puntos.map((p: any) => ({ fecha: corta(p.fecha), kg: p.rm1 }))} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#2a2a2a" /><XAxis dataKey="fecha" {...ejes} /><YAxis {...ejes} width={48} domain={['auto', 'auto']} /><Tooltip {...tip} cursor={{ stroke: '#8a8a8a' }} />
          <Line dataKey="kg" stroke="#ff7a1a" strokeWidth={2} dot={{ r: 4, fill: '#ff7a1a', stroke: '#121212', strokeWidth: 2 }} /></LineChart></ResponsiveContainer></div></>}
  </section>
}
