'use client'
import { useEffect, useRef, useState } from 'react'
import { codigoValido } from '@/lib/fitness/nutricion'

// Escáner de códigos de barras. Chrome en Android trae BarcodeDetector nativo; Safari (iPhone)
// no, y ahí se carga ZXing recién al abrir el escáner para no sumarle peso al resto de la app.
// Solo se acepta una lectura con dígito verificador válido: la cámara a veces lee mal un número.
export default function EscanerBarras({ onCodigo, onCerrar }: { onCodigo: (codigo: string) => void; onCerrar: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const [manual, setManual] = useState('')
  useEffect(() => {
    let vivo = true, stream: MediaStream | null = null, timer: ReturnType<typeof setInterval> | undefined, controles: { stop: () => void } | undefined
    const listo = (c: string) => { if (vivo && codigoValido(c)) { vivo = false; onCodigo(c) } }
    ;(async () => {
      try {
        const Detector = (window as any).BarcodeDetector
        if (Detector && (await Detector.getSupportedFormats?.() || []).includes('ean_13')) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
          if (!video.current) return
          video.current.srcObject = stream; await video.current.play()
          const detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] })
          timer = setInterval(async () => { try { const r = await detector.detect(video.current); if (r[0]) listo(r[0].rawValue) } catch { /* cuadro sin código */ } }, 250)
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser')
          if (!video.current || !vivo) return
          controles = await new BrowserMultiFormatReader().decodeFromConstraints({ video: { facingMode: 'environment' } }, video.current, r => { if (r) listo(r.getText()) })
        }
      } catch (e: any) {
        setError(e?.name === 'NotAllowedError' ? 'Necesitamos permiso para usar la cámara. Podés escribir el código a mano.' : 'No se pudo abrir la cámara. Escribí el código que está debajo de las barras.')
      }
    })()
    return () => { vivo = false; clearInterval(timer); controles?.stop(); stream?.getTracks().forEach(t => t.stop()) }
  }, [onCodigo])
  return <div className="fit-escaner" role="dialog" aria-label="Escanear código de barras">
    <video ref={video} playsInline muted aria-hidden />
    <div className="fit-escaner-marco" aria-hidden />
    {error && <p role="alert" className="fit-error">{error}</p>}
    <form className="fit-filters fit-form" onSubmit={e => { e.preventDefault(); if (codigoValido(manual)) onCodigo(manual); else setError('Revisá el número: no es un código de barras válido.') }}>
      <label>O escribí el código<input inputMode="numeric" pattern="\d*" maxLength={14} value={manual} onChange={e => setManual(e.target.value.replace(/\D/g, ''))} /></label>
      <button className="fit-primary">Buscar</button><button type="button" onClick={onCerrar}>Cerrar</button>
    </form>
  </div>
}
