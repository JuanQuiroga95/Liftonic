import { EQUIVALENCIAS } from './imagenes-legacy.ts'
import { ATRIBUCION, GIFDB_FUENTE, urlImagen } from './gifdb.ts'

const mapa = Object.entries(EQUIVALENCIAS).map(([ref, nueva]) => ({ ref,
  url: urlImagen(`${nueva}/0.jpg`),
  media: [0, 1].map(n => ({ type: 'LINK', url: urlImagen(`${nueva}/${n}.jpg`), fuente: GIFDB_FUENTE, ref: nueva, atribucion: ATRIBUCION })),
}))
// No se eliminan ejercicios ni se alteran IDs, nombres, notas o videos propios.
// Las plantillas antiguas también están protegidas al renderizar por imagenes.ts.
const anterior = (col: string) => `(${col} ILIKE '%hasaneyldrm/exercises-dataset%' OR ${col} ILIKE '%gymvisual.com%')`
export const MIGRAR_IMAGENES_SQL = `WITH mapa AS (
  SELECT * FROM jsonb_to_recordset('${JSON.stringify(mapa).replace(/'/g, "''")}'::jsonb) AS x(ref TEXT, url TEXT, media JSONB)
), cambios AS (
  SELECT e.id,
    CASE WHEN ${anterior('e.video_url')} THEN (
      SELECT m.url FROM mapa m WHERE m.ref = substring(e.video_url from '/videos/([0-9]+)-')
    ) ELSE e.video_url END AS video_url,
    COALESCE((SELECT jsonb_agg(n.valor ORDER BY a.orden, n.orden)
      FROM jsonb_array_elements(e.media) WITH ORDINALITY a(valor, orden)
      LEFT JOIN mapa m ON m.ref = COALESCE(a.valor->>'ref', substring(a.valor->>'url' from '/videos/([0-9]+)-'))
      CROSS JOIN LATERAL jsonb_array_elements(CASE
        WHEN a.valor->>'fuente' = 'gymvisual' OR ${anterior("a.valor->>'url'")}
          THEN COALESCE(m.media, '[]'::jsonb)
        ELSE jsonb_build_array(a.valor) END) WITH ORDINALITY n(valor, orden)
    ), '[]'::jsonb) AS media
  FROM fit_ejercicios e
  WHERE ${anterior('e.video_url')} OR EXISTS (SELECT 1 FROM jsonb_array_elements(e.media) a
    WHERE a->>'fuente' = 'gymvisual' OR ${anterior("a->>'url'")})
)
UPDATE fit_ejercicios e SET video_url = c.video_url,
  video_tipo = CASE WHEN c.video_url IS NULL THEN NULL ELSE e.video_tipo END,
  media = c.media,
  descripcion = replace(e.descripcion, 'GIF: © Gym visual — https://gymvisual.com/', '')
FROM cambios c WHERE e.id = c.id`
