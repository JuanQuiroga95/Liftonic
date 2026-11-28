import { nombreNormalizado } from './validacion.ts'

// Biblioteca de Liftonic: se exportó una sola vez (solo lectura) y el snapshot viaja con el código,
// así la importación corre desde Master en producción sin volver a tocar la base de Liftonic.
type Media = { type: string; url: string }
type Mapeo = { grupo: string; secundarios: string[]; patron: string; equipamiento: string }
type EjercicioLiftonic = { name: string; description?: string | null; variation?: string | null; media?: Media[]; mapeo?: Mapeo }
export type FilaImportacion = { nombre: string; nombre_normalizado: string; descripcion: string; video_url: string | null; video_tipo: 'LINK' | 'UPLOAD' | null; media: Media[]
  grupo_muscular_principal: string | null; grupos_secundarios: string[]; patron: string; equipamiento: string | null }

// Liftonic marca como LINK los videos que migró a su R2, pero son archivos: si se guardan como
// LINK el alumno ve un "Ver video" que abre otra pestaña en vez del reproductor.
export function tipoDeMedia(url: string): 'LINK' | 'UPLOAD' {
  return /\.(mp4|webm|mov)$/i.test(new URL(url).pathname) ? 'UPLOAD' : 'LINK'
}

export function filasLiftonic(ejercicios: EjercicioLiftonic[]): FilaImportacion[] {
  const porNombre = new Map<string, FilaImportacion>()
  for (const e of ejercicios) {
    const nombre = String(e.name || '').trim()
    if (!nombre || nombre.length > 200) continue
    const media = (Array.isArray(e.media) ? e.media : [])
      .filter(m => ['LINK', 'UPLOAD'].includes(m?.type) && typeof m.url === 'string' && /^https:\/\//.test(m.url))
      .map(m => ({ type: tipoDeMedia(m.url), url: m.url }))
    const clave = nombreNormalizado(nombre)
    const previa = porNombre.get(clave)
    // Dos nombres que solo difieren en tildes o mayúsculas son el mismo ejercicio: se juntan sus videos.
    if (previa) {
      previa.media.push(...media.filter(m => !previa.media.some(p => p.url === m.url)))
      previa.video_url ??= previa.media[0]?.url || null
      previa.video_tipo ??= (previa.media[0]?.type as 'LINK' | 'UPLOAD') || null
      continue
    }
    porNombre.set(clave, { nombre, nombre_normalizado: clave, descripcion: [e.description, e.variation].filter(Boolean).join('\n'),
      video_url: media[0]?.url || null, video_tipo: media[0]?.type || null, media,
      // El grupo muscular viene clasificado en el snapshot: sin él el ejercicio no suma al volumen por grupo.
      grupo_muscular_principal: e.mapeo?.grupo || null, grupos_secundarios: (e.mapeo?.secundarios || []).filter(g => g !== e.mapeo?.grupo),
      patron: e.mapeo?.patron || 'otro', equipamiento: e.mapeo?.equipamiento || null })
  }
  return [...porNombre.values()]
}

// Una sola sentencia: o entra la biblioteca entera o nada. Repetirla no duplica (índice por nombre
// normalizado); a un ejercicio ya importado solo le completa el grupo muscular si todavía no lo tenía,
// así nunca pisa una corrección hecha a mano en Master. $1 = JSON de filasLiftonic().
export const INSERTAR_LIFTONIC_SQL = `INSERT INTO fit_ejercicios(nombre,nombre_normalizado,descripcion,video_url,video_tipo,media,
    grupo_muscular_principal,grupos_secundarios,patron,equipamiento,mapeo_revisado,origen,profe_id)
  SELECT nombre,nombre_normalizado,NULLIF(descripcion,''),video_url,video_tipo,media,
    grupo_muscular_principal,ARRAY(SELECT jsonb_array_elements_text(grupos_secundarios)),patron,equipamiento,grupo_muscular_principal IS NOT NULL,'liftonic',NULL
  FROM jsonb_to_recordset($1::jsonb) AS x(nombre TEXT,nombre_normalizado TEXT,descripcion TEXT,video_url TEXT,video_tipo TEXT,media JSONB,
    grupo_muscular_principal TEXT,grupos_secundarios JSONB,patron TEXT,equipamiento TEXT)
  ON CONFLICT (nombre_normalizado) WHERE profe_id IS NULL DO UPDATE SET grupo_muscular_principal=EXCLUDED.grupo_muscular_principal,
    grupos_secundarios=EXCLUDED.grupos_secundarios,patron=EXCLUDED.patron,equipamiento=EXCLUDED.equipamiento,mapeo_revisado=EXCLUDED.mapeo_revisado
  WHERE fit_ejercicios.grupo_muscular_principal IS NULL AND NOT fit_ejercicios.mapeo_revisado RETURNING id`
