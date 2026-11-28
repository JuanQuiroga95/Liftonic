// Biblioteca de fotos de free-exercise-db (Unlicense).
// Los nombres internos gifdb se conservan por compatibilidad con la API anterior.
// Regenerar: node scripts/gifdb/generar-fotos.ts

import { MUSCULOS, nombreNormalizado } from './validacion.ts'

export const GIFDB_REPO = 'yuhonas/free-exercise-db'
export const GIFDB_COMMIT = 'f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5'
export const GIFDB_CDN = `https://raw.githubusercontent.com/${GIFDB_REPO}/${GIFDB_COMMIT}`
export const GIFDB_FUENTE = 'free-exercise-db'
export const ATRIBUCION = 'free-exercise-db · Unlicense — https://github.com/yuhonas/free-exercise-db'

type Musculo = typeof MUSCULOS[number]

/** El servidor conserva los pasos originales; la API muestra el resumen en español. */
export interface EjercicioGif {
  /** Identificador estable de free-exercise-db, usado para evitar duplicados. */
  ref: string
  nombre: string
  nombre_en: string
  /** La zona del cuerpo (Pecho, Piernas, Brazos...): el filtro grueso. */
  zona: string
  /** El músculo principal, con los mismos nombres que el resto de la biblioteca. */
  grupo: Musculo
  secundarios: Musculo[]
  equipamiento: string
  patron: string
  unilateral: boolean
  pasos: string[]
  resumen?: string
  /** Dos fotos consecutivas del movimiento, relativas a exercises/. */
  imagenes: string[]
}

export const urlImagen = (ruta: string) => `${GIFDB_CDN}/exercises/${ruta.split('/').map(encodeURIComponent).join('/')}`

// ── Del inglés del dataset a las categorías de la app ────────────────────────

const ZONAS: Record<string, string> = {
  'upper arms': 'Brazos', 'upper legs': 'Piernas', back: 'Espalda', waist: 'Abdomen', chest: 'Pecho',
  shoulders: 'Hombros', 'lower legs': 'Pantorrillas', 'lower arms': 'Antebrazos', cardio: 'Cardio', neck: 'Cuello',
}
export const zonaDe = (bodyPart: string) => ZONAS[String(bodyPart || '').toLowerCase()] || 'Otros'

// El músculo objetivo del dataset al grupo principal de la app (MUSCULOS).
const GRUPOS: Record<string, Musculo> = {
  abdominals: 'Abdominales', shoulders: 'Deltoides', chest: 'Pecho', quadriceps: 'Cuádriceps', 'middle back': 'Espalda', 'lower back': 'Espalda',
  abs: 'Abdominales', pectorals: 'Pecho', biceps: 'Bíceps', glutes: 'Glúteos', delts: 'Deltoides', triceps: 'Tríceps',
  'upper back': 'Espalda', lats: 'Espalda', traps: 'Espalda', spine: 'Espalda', 'levator scapulae': 'Espalda',
  calves: 'Gemelos', quads: 'Cuádriceps', forearms: 'Antebrazos', 'cardiovascular system': 'Cuerpo completo',
  hamstrings: 'Isquiotibiales', adductors: 'Aductores', abductors: 'Glúteos', 'serratus anterior': 'Pecho',
}
export const grupoDe = (target: string): Musculo => GRUPOS[String(target || '').toLowerCase()] || 'Cuerpo completo'

// Los músculos secundarios vienen con nombres sueltos; los que no tienen par en
// la app (cuello, pies) se descartan en vez de forzarlos a otro grupo.
const SECUNDARIOS: Record<string, Musculo> = {
  shoulders: 'Deltoides', deltoids: 'Deltoides', 'rear deltoids': 'Deltoides', 'rotator cuff': 'Deltoides',
  hamstrings: 'Isquiotibiales', forearms: 'Antebrazos', 'wrist flexors': 'Antebrazos', 'wrist extensors': 'Antebrazos',
  wrists: 'Antebrazos', hands: 'Antebrazos', 'grip muscles': 'Antebrazos', triceps: 'Tríceps', biceps: 'Bíceps',
  brachialis: 'Bíceps', quadriceps: 'Cuádriceps', calves: 'Gemelos', soleus: 'Gemelos', ankles: 'Gemelos',
  'ankle stabilizers': 'Gemelos', shins: 'Gemelos', glutes: 'Glúteos', core: 'Abdominales', obliques: 'Abdominales',
  'hip flexors': 'Abdominales', abdominals: 'Abdominales', 'lower abs': 'Abdominales', chest: 'Pecho', 'upper chest': 'Pecho',
  'lower back': 'Espalda', rhomboids: 'Espalda', trapezius: 'Espalda', 'upper back': 'Espalda', traps: 'Espalda',
  'middle back': 'Espalda', adductors: 'Aductores', abductors: 'Glúteos',
  back: 'Espalda', 'latissimus dorsi': 'Espalda', lats: 'Espalda', groin: 'Aductores', 'inner thighs': 'Aductores',
}
export function secundariosDe(lista: string[], principal: Musculo): Musculo[] {
  const out = new Set<Musculo>()
  for (const m of lista || []) { const g = SECUNDARIOS[String(m).toLowerCase()]; if (g && g !== principal) out.add(g) }
  return Array.from(out)
}

// Con los mismos nombres que trae la biblioteca de Liftonic, así el filtro de
// equipamiento junta los dos orígenes.
const EQUIPOS: Record<string, string> = {
  'body only': 'Peso corporal', machine: 'Máquina', 'foam roll': 'Rodillo', kettlebells: 'Pesa rusa', bands: 'Banda', 'exercise ball': 'Fitball', 'e-z curl bar': 'Barra Z',
  'body weight': 'Peso corporal', dumbbell: 'Mancuerna', cable: 'Polea', barbell: 'Barra', 'olympic barbell': 'Barra',
  'leverage machine': 'Máquina', band: 'Banda', 'resistance band': 'Banda', 'smith machine': 'Smith', kettlebell: 'Pesa rusa',
  weighted: 'Lastre', 'stability ball': 'Fitball', 'ez barbell': 'Barra Z', assisted: 'Asistido', 'sled machine': 'Prensa',
  'medicine ball': 'Balón medicinal', rope: 'Cuerda', roller: 'Rodillo', 'bosu ball': 'Bosu', 'wheel roller': 'Rueda abdominal',
  'upper body ergometer': 'Ergómetro', 'skierg machine': 'SkiErg', hammer: 'Mazo', 'stationary bike': 'Bicicleta fija',
  tire: 'Neumático', 'trap bar': 'Barra hexagonal', 'elliptical machine': 'Elíptica', 'stepmill machine': 'Escaladora',
}
export const equipamientoDe = (equipment: string) => EQUIPOS[String(equipment || '').toLowerCase()] || 'Otro'

/**
 * El patrón de movimiento, deducido del músculo objetivo y del nombre en
 * inglés. El dataset no lo trae; las reglas siguen las que quedaron en la
 * biblioteca de Liftonic (bíceps es tirón, tríceps es empuje...).
 */
export function patronDe(nombreEn: string, target: string): string {
  const n = String(nombreEn || '').toLowerCase()
  const t = String(target || '').toLowerCase()
  if (/stretch|pose\b/.test(n)) return 'otro'
  if (t === 'cardiovascular system' || /\b(run|walk|jump rope|sprint|crawl|burpee)\b/.test(n)) return 'locomoción'
  if (t === 'pectorals' || t === 'triceps') return /row|pull/.test(n) ? 'tirón' : 'empuje'
  if (t === 'biceps' || t === 'lats' || t === 'upper back' || t === 'traps') return /press|push/.test(n) ? 'empuje' : 'tirón'
  if (t === 'delts') return /press|push|jerk/.test(n) ? 'empuje' : /row|pull|face|rear|reverse fly/.test(n) ? 'tirón' : 'otro'
  if (/lunge|split squat|step-?up|bulgarian/.test(n)) return 'zancada'
  if (/deadlift|good morning|hip thrust|bridge|swing|hyperextension|back extension|pull through|rack pull/.test(n)) return 'bisagra'
  if (/squat|leg press|sled 45|hack/.test(n)) return 'sentadilla'
  // El giro manda sobre la plancha: «plancha con giro» es rotación.
  if (t === 'abs') return /twist|rotat|woodchop|russian|side|oblique|wiper|windmill/.test(n) ? 'rotación'
    : /plank|hollow|dead bug|bird dog|pallof|hold|l-sit|v-sit/.test(n) ? 'estabilización' : 'otro'
  return 'otro'
}

export const esUnilateral = (nombreEn: string) =>
  /\b(one|single)[- ](arm|leg|hand|legged)\b|\bunilateral\b/i.test(String(nombreEn || ''))

/**
 * Los pasos vienen como el texto de una lista de Python («['Paso 1.', "Paso 2"]»),
 * con comillas simples o dobles según el contenido. Se lee a mano: no es JSON.
 */
export function pasosDe(texto: string): string[] {
  // Algunos traen los pasos pegados en un solo texto, separados por «.,»: se
  // cortan ahí (coma pegada al punto y mayúscula después).
  const cortar = (p: string) => p.split(/(?<=[.!?…])\s*,\s*(?=[A-ZÁÉÍÓÚÑ¿¡])/).map(x => x.trim()).filter(Boolean)
  const s = String(texto || '').trim()
  if (!s.startsWith('[')) return cortar(s)
  return pasosDeLista(s).flatMap(cortar)
}

function pasosDeLista(s: string): string[] {
  const out: string[] = []
  let i = 1
  while (i < s.length) {
    const c = s[i]
    if (c === "'" || c === '"') {
      let j = i + 1, buf = ''
      while (j < s.length && s[j] !== c) {
        if (s[j] === '\\' && j + 1 < s.length) { const e = s[j + 1]; buf += e === 'n' ? '\n' : e; j += 2 } else buf += s[j++]
      }
      out.push(buf.trim())
      i = j + 1
    } else i++
  }
  return out.filter(Boolean)
}

// ── Búsqueda y filtros del panel ─────────────────────────────────────────────

export interface FiltrosGif { texto?: string; zona?: string; grupo?: string; equipamiento?: string; patron?: string }

/**
 * Filtra el catálogo. El texto ignora tildes y mayúsculas, y busca cada palabra
 * por separado en el nombre en castellano y en inglés: «press mancuerna»
 * encuentra «Press de banca con mancuernas», y «bench press» también.
 */
export function filtrarGif(lista: EjercicioGif[], f: FiltrosGif): EjercicioGif[] {
  const palabras = nombreNormalizado(f.texto || '').split(' ').filter(Boolean)
  return lista.filter(e => {
    if (f.zona && e.zona !== f.zona) return false
    if (f.grupo && e.grupo !== f.grupo) return false
    if (f.equipamiento && e.equipamiento !== f.equipamiento) return false
    if (f.patron && e.patron !== f.patron) return false
    if (!palabras.length) return true
    const donde = `${nombreNormalizado(e.nombre)} ${nombreNormalizado(e.nombre_en)}`
    return palabras.every(p => donde.includes(p))
  })
}

/** Las opciones de cada filtro con cuántos ejercicios tiene, de más a menos. */
export function opcionesDe(lista: EjercicioGif[], campo: 'zona' | 'grupo' | 'equipamiento' | 'patron'): { valor: string; n: number }[] {
  const m = new Map<string, number>()
  for (const e of lista) m.set(e[campo], (m.get(e[campo]) || 0) + 1)
  return Array.from(m, ([valor, n]) => ({ valor, n })).sort((a, b) => b.n - a.n || a.valor.localeCompare(b.valor))
}

/** La atribución queda en media; la descripción solo contiene la indicación técnica. */
export function descripcionDe(e: EjercicioGif): string {
  return e.resumen || 'Este ejercicio no incluye instrucciones escritas.'
}

/** Actualiza solo la descripción automática anterior, respetando los cambios del profe. */
export function actualizarDescripcionGif<T extends { descripcion?: string; media?: unknown }>(fila: T, catalogo: Map<string, EjercicioGif>): T {
  if (!Array.isArray(fila.media)) return fila
  const ref = fila.media.find(m => m?.fuente === GIFDB_FUENTE && typeof m.ref === 'string')?.ref
  const e = typeof ref === 'string' ? catalogo.get(ref) : undefined
  if (!e) return fila
  const anterior = [...e.pasos.map((p, i) => `${i + 1}. ${p}`), '', `Fotos: ${ATRIBUCION}`].join('\n').slice(0, 5000)
  return fila.descripcion === anterior ? { ...fila, descripcion: descripcionDe(e) } : fila
}

// ── Importar a la biblioteca del profe ───────────────────────────────────────
//
// Una sola consulta (cada ida a Neon cuenta): si el profe ya lo había sumado
// devuelve ese ejercicio con ya = true, aunque le haya cambiado el nombre,
// porque la marca queda en media; si no, lo inserta. Un nombre que ya usa
// otro ejercicio suyo choca con el índice único (código 23505).
// $1 = id del profe, $2 = ref del dataset, $3 = JSON de filaImportarGif().
export const IMPORTAR_GIF_SQL = `WITH previo AS (
    SELECT e.id FROM fit_ejercicios e, jsonb_array_elements(e.media) m
    WHERE e.profe_id = $1 AND m->>'fuente' = '${GIFDB_FUENTE}' AND m->>'ref' = $2 LIMIT 1
  ), nuevo AS (
    INSERT INTO fit_ejercicios(nombre,nombre_normalizado,grupo_muscular_principal,grupos_secundarios,patron,equipamiento,unilateral,
      descripcion,video_url,video_tipo,media,origen,profe_id,gym_id,mapeo_revisado)
    SELECT x.nombre,x.nombre_normalizado,x.grupo,ARRAY(SELECT jsonb_array_elements_text(x.secundarios)),x.patron,x.equipamiento,x.unilateral,
      x.descripcion,x.video_url,'LINK',x.media,'profe',p.usuario_id,p.gym_id,true
    FROM fit_profes p, jsonb_to_record($3::jsonb) AS x(nombre TEXT,nombre_normalizado TEXT,grupo TEXT,secundarios JSONB,patron TEXT,
      equipamiento TEXT,unilateral BOOLEAN,descripcion TEXT,video_url TEXT,media JSONB)
    WHERE p.usuario_id = $1 AND NOT EXISTS (SELECT 1 FROM previo)
    RETURNING id
  )
  SELECT id, false AS ya FROM nuevo UNION ALL SELECT id, true AS ya FROM previo`

/** Lo que se guarda de un ejercicio del catálogo: sale todo del servidor, nunca del pedido. */
export function filaImportarGif(e: EjercicioGif) {
  const url = urlImagen(e.imagenes[0])
  return {
    nombre: e.nombre, nombre_normalizado: nombreNormalizado(e.nombre), grupo: e.grupo, secundarios: e.secundarios,
    patron: e.patron, equipamiento: e.equipamiento, unilateral: e.unilateral, descripcion: descripcionDe(e), video_url: url,
    media: e.imagenes.map(imagen => ({ type: 'LINK', url: urlImagen(imagen), fuente: GIFDB_FUENTE, ref: e.ref, atribucion: ATRIBUCION })),
  }
}
