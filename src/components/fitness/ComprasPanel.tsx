'use client'
import { useEffect, useState } from 'react'
import { todayLocal, addDays } from '@/lib/localDate'
import { lunesDe } from '@/lib/fitness/sesiones'
import type { listaCompras } from '@/lib/fitness/compras'
import { fitApi, mensajeError } from './api'
export default function ComprasPanel() {
  const [semana, setSemana] = useState(lunesDe(todayLocal()))
  const [datos, setDatos] = useState<ReturnType<typeof listaCompras> | null>(null), [error, setError] = useState('')
  useEffect(() => { let activo = true; setDatos(null); setError(''); fitApi(`nutricion/compras?semana=${semana}`).then(d => { if (activo) setDatos(d) }).catch(e => { if (activo) setError(mensajeError(e)) }); return () => { activo = false } }, [semana])
  return <section className="fit-card"><h2>Lista de compras semanal</h2><div className="fit-actions"><button aria-label="Compras de la semana anterior" onClick={() => setSemana(addDays(semana, -7))}>←</button><span>Desde {semana}</span><button aria-label="Compras de la semana siguiente" onClick={() => setSemana(addDays(semana, 7))}>→</button></div>
    {error ? <p role="alert" className="fit-error">{error}</p> : !datos ? <p>Preparando lista…</p> : <><p className="fit-nota">Ingredientes del plan asignado para {datos.dias} días de esta semana. Se suman las cantidades diarias de cada comida; las alternativas no se agregan a la compra.</p>
      {datos.items.length ? <ul key={semana}>{datos.items.map((i, n) => <li key={n}><label><input type="checkbox" /> {i.nombre}: {i.cantidad.toLocaleString('es-AR')} {i.unidad}</label></li>)}</ul> : <p>No hay ingredientes cargados para comprar.</p>}
      {!!datos.pendientes.length && <p>Faltan ingredientes y cantidades en estas comidas: {datos.pendientes.join(', ')}. Tu coach puede completarlos en el plan.</p>}</>}
  </section>
}
