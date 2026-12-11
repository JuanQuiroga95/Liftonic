'use client'

// ─── Extracción de poses en el navegador ────────────────────────────────────
// MediaPipe PoseLandmarker corre en el celular o la compu: el video no se sube
// a ningún lado. Se recorre el clip cuadro por cuadro moviendo un <video>
// oculto (seek) y en cada posición se detectan los 33 puntos del cuerpo.
//
// El motor (~15 MB de WebAssembly) y el modelo (~5–9 MB) se bajan del CDN
// oficial la primera vez y después quedan en el caché del navegador.

import type { NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { PosesCrudas } from '@/lib/fit/tecnica/tipos'

const VERSION = '1.3.0'
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`
const MODELOS = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
}
export type Modelo = keyof typeof MODELOS

/** En celulares y equipos chicos, el modelo liviano: el completo puede tardar minutos. */
export function modeloSugerido(): Modelo {
  if (typeof window === 'undefined') return 'lite'
  const tactil = window.matchMedia?.('(pointer: coarse)').matches
  const nucleos = navigator.hardwareConcurrency ?? 4
  return tactil || nucleos <= 4 ? 'lite' : 'full'
}

let cache: { modelo: Modelo; detector: PoseLandmarker } | null = null
// El modo video pide marcas de tiempo siempre crecientes, también entre un
// clip y el siguiente con el mismo detector: cada clip arranca después del anterior.
let reloj = 0

async function crearDetector(modelo: Modelo): Promise<PoseLandmarker> {
  if (cache?.modelo === modelo) return cache.detector
  cache?.detector.close()
  cache = null
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
  const vision = await FilesetResolver.forVisionTasks(WASM)
  const opciones = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: MODELOS[modelo], delegate },
    runningMode: 'VIDEO' as const, numPoses: 1,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  })
  let detector
  try { detector = await PoseLandmarker.createFromOptions(vision, opciones('GPU')) }
  catch { detector = await PoseLandmarker.createFromOptions(vision, opciones('CPU')) }
  cache = { modelo, detector }
  return detector
}

function esperar(video: HTMLVideoElement, evento: string, ms = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { limpiar(); reject(new Error('El video no responde. Probá con otro archivo.')) }, ms)
    const ok = () => { limpiar(); resolve() }
    const mal = () => { limpiar(); reject(new Error('El navegador no puede abrir este video. Probá grabarlo de nuevo o en MP4.')) }
    const limpiar = () => { clearTimeout(t); video.removeEventListener(evento, ok); video.removeEventListener('error', mal) }
    video.addEventListener(evento, ok, { once: true })
    video.addEventListener('error', mal, { once: true })
  })
}

export interface Progreso { etapa: 'modelo' | 'cuadros'; hecho: number; total: number }

export async function extraerPoses(url: string, opciones: {
  fps: number; modelo: Modelo; maxSegundos: number
  onProgreso: (p: Progreso) => void; cancelado: () => boolean
}): Promise<PosesCrudas> {
  opciones.onProgreso({ etapa: 'modelo', hecho: 0, total: 1 })
  const detector = await crearDetector(opciones.modelo)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url
  await esperar(video, 'loadeddata')
  const duracion = Math.min(video.duration || 0, opciones.maxSegundos)
  if (!(duracion > 0.5)) throw new Error('El video es demasiado corto.')
  const total = Math.floor(duracion * opciones.fps)
  const cuadros: PosesCrudas['cuadros'] = []
  try {
    for (let i = 0; i < total; i++) {
      if (opciones.cancelado()) throw new Error('cancelado')
      const t = i / opciones.fps
      if (Math.abs(video.currentTime - t) > 1e-3) {
        video.currentTime = t
        await esperar(video, 'seeked')
      }
      const r = detector.detectForVideo(video, reloj + Math.round(t * 1000) + 1)
      const pose = r?.landmarks?.[0]
      cuadros.push(pose ? pose.map((p: NormalizedLandmark) => ({ x: p.x, y: p.y, visibility: p.visibility })) : null)
      if (i % 3 === 0 || i === total - 1) opciones.onProgreso({ etapa: 'cuadros', hecho: i + 1, total })
    }
    return { fps: opciones.fps, ancho: video.videoWidth, alto: video.videoHeight, duracionMs: Math.round(duracion * 1000), cuadros }
  } finally {
    reloj += Math.round(duracion * 1000) + 1000
    video.removeAttribute('src')
    video.load()
  }
}
