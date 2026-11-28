// ─── Achicar una imagen antes de mandarla ────────────────────────────────────
//
// Una captura de un celular pesa varios megas y se guarda como texto en la
// base (data URL, igual que las fotos de los jugadores y las canchas). Sin
// achicarla, mandar la pantalla del error tarda una eternidad con datos
// móviles y llena la tabla.
//
// 1400 px de lado alcanzan para leer cualquier pantalla de la app, y la
// calidad 0.72 en JPG deja los textos legibles.

export const LADO_MAX = 1400
export const CALIDAD = 0.72
/** Tope de lo que se acepta guardar, ya achicada. */
export const MAX_BYTES = 2_500_000

/**
 * Las medidas que le quedan a una imagen al entrar en un cuadrado de `max`.
 *
 * Va aparte porque es la única parte que se puede probar sin un navegador: el
 * resto necesita un canvas de verdad.
 */
export function dimensionesAchicadas(ancho: number, alto: number, max = LADO_MAX): { ancho: number; alto: number } {
  const w = Math.max(1, Math.round(ancho))
  const h = Math.max(1, Math.round(alto))
  if (w <= max && h <= max) return { ancho: w, alto: h }
  const escala = max / Math.max(w, h)
  return { ancho: Math.max(1, Math.round(w * escala)), alto: Math.max(1, Math.round(h * escala)) }
}

/** Cuántos bytes ocupa un data URL, sin volver a armarlo. */
export function pesoDeDataUrl(dataUrl: string): number {
  const coma = String(dataUrl || '').indexOf(',')
  if (coma < 0) return 0
  const base64 = dataUrl.length - coma - 1
  return Math.round(base64 * 3 / 4)
}

/**
 * La imagen elegida, achicada y en data URL.
 *
 * Si el navegador no puede dibujarla --un formato raro, un archivo roto-- se
 * devuelve tal cual vino: vale más una imagen grande que ninguna.
 */
export function achicarImagen(file: File, max = LADO_MAX): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'))
    reader.onload = () => {
      const original = String(reader.result || '')
      const img = new Image()
      img.onerror = () => resolve(original)
      img.onload = () => {
        try {
          const { ancho, alto } = dimensionesAchicadas(img.naturalWidth, img.naturalHeight, max)
          const canvas = document.createElement('canvas')
          canvas.width = ancho
          canvas.height = alto
          const ctx = canvas.getContext('2d')
          if (!ctx) return resolve(original)
          ctx.drawImage(img, 0, 0, ancho, alto)
          const chica = canvas.toDataURL('image/jpeg', CALIDAD)
          resolve(chica.length < original.length ? chica : original)
        } catch {
          resolve(original)
        }
      }
      img.src = original
    }
    reader.readAsDataURL(file)
  })
}
