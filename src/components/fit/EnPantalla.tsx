'use client'
// Dibuja su contenido directamente en <body>, fuera de las pantallas. Cada pestaña entra
// con una animación (fx-sube) que deja una transformación aplicada, y eso hace que todo lo
// "position: fixed" de adentro quede atado a la pestaña en vez de a la pantalla: el
// temporizador de descanso aparecía al final de la página. Desde acá sigue a la persona.
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export default function EnPantalla({ children }: { children: ReactNode }) {
  const [montado, setMontado] = useState(false)
  useEffect(() => setMontado(true), [])
  return montado ? createPortal(children, document.body) : null
}
