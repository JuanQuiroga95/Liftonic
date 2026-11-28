// Vista previa chiquita del ejercicio para el constructor de sesiones: el profe ve
// qué agregó sin abrir el video. Los videos subidos (casi toda la biblioteca de
// Liftonic) muestran un cuadro del arranque; de YouTube se usa su miniatura.
import { resolverImagenAnterior } from './imagenes.ts'
export type Miniatura = { tipo: 'video' | 'imagen'; src: string }

const ID_YOUTUBE = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/

export function miniaturaDe(url?: string | null, tipo?: string | null): Miniatura | null {
  url = resolverImagenAnterior(url)
  if (!url || !/^https:\/\//.test(url)) return null
  if (/\.(jpe?g|png|gif|webp)(\?|$)/i.test(url)) return { tipo: 'imagen', src: url }
  // #t=0.5: sin esto varios navegadores (iOS) dejan el cuadro en negro hasta darle play.
  if (tipo === 'UPLOAD') return { tipo: 'video', src: url.includes('#') ? url : `${url}#t=0.5` }
  const yt = url.match(ID_YOUTUBE)
  return yt ? { tipo: 'imagen', src: `https://img.youtube.com/vi/${yt[1]}/mqdefault.jpg` } : null
}
