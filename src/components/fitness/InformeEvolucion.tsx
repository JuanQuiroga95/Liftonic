'use client'
import { useState } from 'react'
import { informeEvolucionHtml, resumenWhatsapp, type DatosInforme } from '@/lib/fitness/informe'
import { addDays, todayLocal } from '@/lib/localDate'
import { openPrintOverlay } from './printOverlay'
import { fitApi, mensajeError } from './api'

// El informe de evolución del cliente, desde su ficha: se arma al tocar el
// botón con lo que ya hay (evaluaciones, RM, progreso y bienestar) y sale para
// imprimir o guardar en PDF; WhatsApp abre el chat con el resumen escrito.

const PERIODOS = [['30', '30 días'], ['90', '3 meses'], ['180', '6 meses'], ['todo', 'Todo']] as const

export default function InformeEvolucion({ cliente, studentId }: { studentId?: string; cliente: { id: number; nombre: string; objetivo?: string; foto_url?: string; telefono?: string } }) {
  const [dias, setDias] = useState<string>('90')
  const [ocupado, setOcupado] = useState<'pdf' | 'wa' | null>(null)
  const [error, setError] = useState('')

  async function datos(): Promise<DatosInforme> {
    const hoy = todayLocal(), q = `cliente_id=${cliente.id}`
    const [e, t, p, b] = await Promise.all([
      fitApi(`evaluaciones?${q}`),
      fitApi(`tests-rm?${q}`).catch(() => ({ tests: [] })),
      fitApi(`progreso?${q}&hoy=${hoy}`).catch(() => null),
      (studentId ? fetch(`/api/fit/checkin?student_id=${encodeURIComponent(studentId)}&hoy=${hoy}`).then(async r => {if(!r.ok) throw new Error('No se pudo cargar el bienestar');return r.json();}) : fitApi(`bienestar?${q}&hoy=${hoy}`)),
    ])
    const evaluaciones = e.evaluaciones || []
    // «Todo»: desde la primera evaluación (vienen de la más nueva a la más vieja).
    const desde = dias === 'todo' ? (evaluaciones.at(-1)?.fecha || addDays(hoy, -364)) : addDays(hoy, -Number(dias) + 1)
    return { cliente, desde, hasta: hoy, evaluaciones, tests: t.tests || [], progreso: p, checkins: b.checkins || [], dolores: b.dolores || [] }
  }
  async function pdf() {
    setOcupado('pdf'); setError('')
    try { openPrintOverlay(informeEvolucionHtml(await datos())) } catch (e) { setError(mensajeError(e)) } finally { setOcupado(null) }
  }
  async function whatsapp() {
    // La pestaña se abre antes del await para que el navegador no la bloquee.
    const w = window.open('', '_blank')
    setOcupado('wa'); setError('')
    try {
      const tel = (cliente.telefono || '').replace(/\D/g, '')
      const url = `https://wa.me/${tel}?text=${encodeURIComponent(resumenWhatsapp(await datos()) + '\n\nTe mando el PDF completo acá 👇')}`
      if (w) w.location.href = url; else window.location.href = url
    } catch (e) { w?.close(); setError(mensajeError(e)) } finally { setOcupado(null) }
  }
  return (
    <div className="ie">
      <div><p className="fit-eyebrow">Informe de evolución</p><p className="fit-nota">Fotos antes y después, medidas, fuerza, adherencia y bienestar, en un PDF listo para mandarle.</p></div>
      <div className="ie-periodo" role="radiogroup" aria-label="Período del informe">{PERIODOS.map(([v, t]) => <button key={v} type="button" role="radio" aria-checked={dias === v} onClick={() => setDias(v)}>{t}</button>)}</div>
      <div className="fit-actions">
        <button className="fit-primary" disabled={!!ocupado} onClick={pdf}>{ocupado === 'pdf' ? 'Armando…' : '📄 Ver / guardar PDF'}</button>
        <button disabled={!!ocupado} onClick={whatsapp} title={cliente.telefono ? undefined : 'No tiene teléfono cargado: vas a elegir el chat a mano'}>{ocupado === 'wa' ? 'Abriendo…' : '💬 Enviar por WhatsApp'}</button>
      </div>
      {error && <p role="alert" className="fit-error">{error}</p>}
    </div>
  )
}
