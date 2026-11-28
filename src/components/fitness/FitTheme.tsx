'use client'
import { useEffect } from 'react'

export default function FitTheme() {
  useEffect(() => {
    document.body.dataset.producto = 'fitness'
    return () => { delete document.body.dataset.producto }
  }, [])
  return null
}
