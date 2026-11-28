'use client'
import { useEffect, useState } from 'react'
import { BENEFICIOS_PREMIUM, TODAS_FUNCIONES_FIT, type FuncionFit } from '@/lib/fitness/planes'
import { fitApi } from './api'

type Me = { rol: string; plan: string | null; plan_nombre: string | null; planes_divididos: boolean; funciones: FuncionFit[] }
let pedido: Promise<Me> | null = null
// Una sola consulta por carga de la app: todas las pantallas comparten la respuesta.
const traerMe = () => (pedido ??= fitApi<Me>('me').catch(e => { pedido = null; throw e }))

/**
 * Funciones del plan que ve esta cuenta. Mientras carga (o si falla) se asume todo habilitado:
 * las APIs validan igual, y es preferible no esconder nada por un error de red.
 */
export function usePlanFit() {
  const [me, setMe] = useState<Me | null>(null)
  useEffect(() => { let vivo = true; traerMe().then(m => { if (vivo) setMe(m) }).catch(() => {}); return () => { vivo = false } }, [])
  const funciones = me?.funciones ?? [...TODAS_FUNCIONES_FIT]
  return { tiene: (f: FuncionFit) => funciones.includes(f), rol: me?.rol, cargado: !!me }
}

/** Aviso de función Premium. Solo aparece si Master activó la división en planes y el plan no la incluye. */
export function AvisoPremium({ titulo, rol }: { titulo: string; rol?: string }) {
  return <section className="fit-card fit-premium-aviso">
    <div className="fit-premium-cabecera"><span className="fit-premium-chip">👑 PREMIUM</span><h3>{titulo}</h3></div>
    <ul className="fit-premium-lista">{BENEFICIOS_PREMIUM.map(b => <li key={b.titulo}><span aria-hidden>{b.icono}</span><div><strong>{b.titulo}</strong><small>{b.texto}</small></div></li>)}</ul>
    <p className="fit-nota">{rol === 'profe_fit' ? 'Escribinos para pasar tu cuenta a Premium: lo activamos al instante, para vos y todos tus clientes.' : 'Está incluido en el plan Premium. Consultale a tu profe.'}</p>
  </section>
}
