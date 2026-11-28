export const TIPOS_ARCHIVO_EJERCICIO: Record<string, string> = {
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'image/gif': 'gif',
}
export const MAX_ARCHIVO_EJERCICIO = 200 * 1024 * 1024
export const ERROR_ARCHIVO_EJERCICIO = 'Elegí un video MP4, WebM o MOV, o un GIF, de hasta 200 MB.'

/** Algunos dispositivos entregan el MIME vacío al elegir un archivo local. */
export function tipoArchivoEjercicio(file: { name: string; type: string }): string {
  const tipo = file.type.toLowerCase()
  if (tipo && tipo !== 'application/octet-stream') return Object.hasOwn(TIPOS_ARCHIVO_EJERCICIO, tipo) ? tipo : ''
  const extension = file.name.split('.').pop()?.toLowerCase()
  return Object.keys(TIPOS_ARCHIVO_EJERCICIO).find(t => TIPOS_ARCHIVO_EJERCICIO[t] === extension) || ''
}
export function archivoEjercicioValido(contentType: string, size: number): boolean {
  return Object.hasOwn(TIPOS_ARCHIVO_EJERCICIO, contentType) && Number.isSafeInteger(size) && size > 0 && size <= MAX_ARCHIVO_EJERCICIO
}

/** Las imágenes del catálogo ya tienen otra pestaña; los archivos propios deben poder elegirse. */
export function mostrarEjercicioEnConstructor(e: { profe_id: number | null; video_url: string; oculto: boolean }): boolean {
  return !e.oculto && (e.profe_id != null || !/\.(gif|webp|png|jpe?g)(\?|$)/i.test(e.video_url || ''))
}
