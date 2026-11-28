import { EQUIVALENCIAS } from './imagenes-legacy.ts'
import { GIFDB_CDN, urlImagen } from './gifdb.ts'

/** Evita solicitar imágenes de Gym visual, incluso desde plantillas antiguas. */
export function resolverImagenAnterior(url?: string | null): string | null {
  if (!url) return null
  if (!/hasaneyldrm\/exercises-dataset|gymvisual\.com/i.test(url)) return url
  const ref = url.match(/\/videos\/(\d+)-[^/]+\.gif(?:[?#]|$)/i)?.[1]
  const nueva = ref && EQUIVALENCIAS[ref]
  return nueva ? urlImagen(`${nueva}/0.jpg`) : null
}

/** Solo se infiere la segunda foto para nuestro catálogo fijado a un commit. */
export function fotosDelMovimiento(url?: string | null): string[] {
  const primera = resolverImagenAnterior(url)
  if (!primera) return []
  return primera.startsWith(`${GIFDB_CDN}/exercises/`) && /\/0\.jpg$/.test(primera)
    ? [primera, primera.replace(/\/0\.jpg$/, '/1.jpg')] : [primera]
}
