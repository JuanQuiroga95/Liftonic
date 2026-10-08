// Readiness y bodychart (adaptado del Fitness de Wellness).
//
// Antes de entrenar, el alumno contesta en diez segundos cómo llega: sueño, energía, estrés y
// ánimo (1 a 5) y si le duele algo. Si le duele, lo marca en el cuerpo con la intensidad. De ahí
// sale un puntaje 0–100, un semáforo y una sugerencia; el profe ve el semáforo de cada alumno y
// el mapa de calor de sus molestias. Todo lo de acá es puro (sin base).

export const ESCALAS = [
  { key: 'sueno', label: 'Sueño', pregunta: '¿Cómo dormiste?', caras: ['😫', '😕', '😐', '🙂', '😴'], extremos: ['Muy mal', 'Excelente'] },
  { key: 'energia', label: 'Energía', pregunta: '¿Con cuánta energía llegás?', caras: ['🪫', '😮‍💨', '😐', '💪', '⚡'], extremos: ['Sin nada', 'A tope'] },
  { key: 'estres', label: 'Estrés', pregunta: '¿Cuánto estrés tenés?', caras: ['😌', '🙂', '😐', '😣', '🤯'], extremos: ['Nada', 'Muchísimo'] },
  { key: 'animo', label: 'Ánimo', pregunta: '¿Cómo está tu ánimo?', caras: ['😞', '😕', '😐', '😊', '🤩'], extremos: ['Bajón', 'Excelente'] },
] as const
export type EscalaKey = typeof ESCALAS[number]['key']

export const TIPOS_DOLOR = ['dolor', 'molestia', 'rigidez'] as const
export type TipoDolor = typeof TIPOS_DOLOR[number]
export type Vista = 'frente' | 'espalda'
export type Lado = 'izq' | 'der' | null
export type Dolor = { vista: Vista; zona: string; lado: Lado; intensidad: number; tipo: TipoDolor }

/**
 * El puntaje del día. Sueño, energía y ánimo suman; el estrés resta (se invierte).
 * El dolor descuenta según la peor zona: un 3 casi no mueve, un 8 sí.
 */
export function puntajeReadiness(c: Record<EscalaKey, number> & { dolores?: Pick<Dolor, 'intensidad'>[] }): number {
  const base = (c.sueno + c.energia + c.animo + (6 - c.estres)) / 4
  const peorDolor = Math.max(0, ...(c.dolores || []).map(d => d.intensidad))
  const castigo = peorDolor <= 2 ? 0 : (peorDolor - 2) * 4.5
  return Math.max(0, Math.min(100, Math.round((base - 1) / 4 * 100 - castigo)))
}

export type Semaforo = 'verde' | 'amarillo' | 'rojo'
export const semaforo = (p: number): Semaforo => p >= 75 ? 'verde' : p >= 50 ? 'amarillo' : 'rojo'
export const COLOR_SEMAFORO: Record<Semaforo, string> = { verde: '#22c55e', amarillo: '#f59e0b', rojo: '#ef4444' }

/** Qué hacer hoy con ese puntaje. Para el alumno: concreta y sin alarmar. */
export function sugerencia(p: number, dolores: Pick<Dolor, 'zona' | 'intensidad'>[] = []): { titulo: string; texto: string } {
  const fuertes = Array.from(new Set(dolores.filter(d => d.intensidad >= 6).map(d => nombreZona(d.zona).toLowerCase())))
  const zona = fuertes.length ? ` Evitá cargar ${fuertes.slice(0, 2).join(' y ')} y avisale a tu profe si empeora.` : ''
  if (p >= 75) return { titulo: 'Listo para entrenar fuerte', texto: `Llegás bien: hacé la sesión como está planificada.${zona}` }
  if (p >= 50) return { titulo: 'Entrená, pero escuchá al cuerpo', texto: `Hacé la sesión y, si las primeras series pesan más de lo normal, dejá una o dos repeticiones en reserva extra.${zona}` }
  return { titulo: 'Día para bajar la intensidad', texto: `Hoy conviene una serie menos por ejercicio y cargas un 10–15 % más livianas, o priorizar movilidad.${zona}` }
}

// ─── El cuerpo ────────────────────────────────────────────────────────────────
// Render anatómico de 1024×1024 (/anatomy-render.png): frente a la izquierda, espalda a la
// derecha. De frente, lo que se ve a la izquierda de la imagen es el lado DERECHO del alumno.

export const IMAGEN_CUERPO = '/anatomy-render.png'
export type Forma = { cx: number; cy: number; r: number }

const LABEL: Record<string, string> = {
  cabeza: 'Cabeza', cuello: 'Cuello', hombro: 'Hombro', pecho: 'Pectoral', biceps: 'Bíceps', antebrazo: 'Antebrazo',
  abdomen: 'Abdomen', muneca: 'Muñeca', mano: 'Mano', cadera: 'Cadera', pubis: 'Pubis / inguinal', aductor: 'Aductor',
  cuadriceps: 'Cuádriceps', rodilla: 'Rodilla', tibia: 'Tibia', tobillo: 'Tobillo', pie: 'Pie',
  nuca: 'Nuca', trapecio: 'Trapecio', espalda_alta: 'Espalda alta', triceps: 'Tríceps', codo: 'Codo', lumbar: 'Lumbar',
  gluteo: 'Glúteo', isquio: 'Isquiotibial', gemelo: 'Gemelo', talon: 'Talón / Aquiles',
}
type P = [zona: string, lado: 'izq' | 'der' | null, cx: number, cy: number, r: number]
const PUNTOS: Record<Vista, P[]> = {
  frente: [
    ['cabeza', null, 263, 78, 42], ['cuello', null, 263, 155, 18],
    ['hombro', 'der', 178, 200, 28], ['hombro', 'izq', 350, 200, 28],
    ['pecho', 'der', 228, 272, 42], ['pecho', 'izq', 298, 272, 42],
    ['biceps', 'der', 160, 325, 22], ['biceps', 'izq', 365, 325, 22],
    ['antebrazo', 'der', 113, 408, 20], ['antebrazo', 'izq', 409, 408, 20],
    ['abdomen', null, 263, 378, 38],
    ['muneca', 'der', 94, 469, 18], ['muneca', 'izq', 433, 471, 18],
    ['mano', 'der', 90, 496, 20], ['mano', 'izq', 434, 496, 20],
    ['cadera', 'der', 195, 455, 26], ['cadera', 'izq', 335, 455, 26], ['pubis', null, 263, 462, 20],
    ['aductor', 'der', 250, 545, 22], ['aductor', 'izq', 278, 545, 22],
    ['cuadriceps', 'der', 199, 577, 38], ['cuadriceps', 'izq', 335, 576, 38],
    ['rodilla', 'der', 199, 707, 22], ['rodilla', 'izq', 323, 703, 22],
    ['tibia', 'der', 190, 809, 28], ['tibia', 'izq', 338, 806, 28],
    ['tobillo', 'der', 195, 906, 18], ['tobillo', 'izq', 329, 905, 18],
    ['pie', 'der', 195, 980, 15], ['pie', 'izq', 329, 980, 15],
  ],
  espalda: [
    ['nuca', null, 762, 155, 22], ['trapecio', null, 762, 222, 35],
    ['hombro', 'izq', 665, 200, 28], ['hombro', 'der', 858, 200, 28],
    ['espalda_alta', null, 762, 305, 48],
    ['triceps', 'izq', 645, 325, 22], ['triceps', 'der', 878, 325, 22],
    ['codo', 'izq', 632, 402, 20], ['codo', 'der', 892, 402, 20],
    ['lumbar', null, 762, 442, 38],
    ['muneca', 'izq', 620, 535, 18], ['muneca', 'der', 903, 535, 18],
    ['gluteo', 'izq', 717, 495, 38], ['gluteo', 'der', 808, 495, 38],
    ['isquio', 'izq', 717, 638, 43], ['isquio', 'der', 808, 638, 43],
    ['gemelo', 'izq', 704, 764, 33], ['gemelo', 'der', 833, 764, 33],
    ['talon', 'izq', 717, 948, 18], ['talon', 'der', 839, 942, 18],
  ],
}

export type Zona = { id: string; zona: string; vista: Vista; lado: Lado; label: string; forma: Forma }
export const zonaId = (d: Pick<Dolor, 'vista' | 'zona' | 'lado'>) => `${d.vista}.${d.zona}${d.lado ? `.${d.lado}` : ''}`
export function nombreZona(zona: string, lado: Lado = null): string {
  const base = LABEL[zona] || zona
  return lado ? `${base} (${lado}.)` : base
}
export function zonasDe(vista: Vista): Zona[] {
  return PUNTOS[vista].map(([zona, lado, cx, cy, r]) => ({
    id: zonaId({ vista, zona, lado }), zona, vista, lado, label: nombreZona(zona, lado), forma: { cx, cy, r },
  }))
}
export const zonaValida = (d: Pick<Dolor, 'vista' | 'zona' | 'lado'>) =>
  (d.vista === 'frente' || d.vista === 'espalda') && zonasDe(d.vista).some(z => z.id === zonaId(d))

// ─── Lo que el profe tiene que saber ──────────────────────────────────────────
export type RegistroDolor = Dolor & { fecha: string }

export const restarDias = (fecha: string, dias: number) => {
  const d = new Date(`${fecha}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - dias)
  return d.toISOString().slice(0, 10)
}

/** Zonas que piden atención: una molestia fuerte (7+) o la misma zona en 3 días de los últimos 14. */
export function alertasDolor(registros: RegistroDolor[], hoy: string) {
  const corte = restarDias(hoy, 13)
  const porZona = new Map<string, RegistroDolor[]>()
  for (const r of registros) if (r.fecha >= corte && r.fecha <= hoy) {
    const k = zonaId(r); porZona.set(k, [...(porZona.get(k) || []), r])
  }
  const out: { id: string; label: string; veces: number; maxima: number; ultima: string; motivo: string }[] = []
  for (const [id, rs] of Array.from(porZona.entries())) {
    const dias = new Set(rs.map(r => r.fecha)).size
    const maxima = Math.max(...rs.map(r => r.intensidad))
    if (dias < 3 && maxima < 7) continue
    const r0 = rs[0]
    out.push({
      id, label: nombreZona(r0.zona, r0.lado) + (r0.vista === 'espalda' ? ' · espalda' : ''), veces: dias, maxima,
      ultima: rs.map(r => r.fecha).sort().slice(-1)[0],
      motivo: maxima >= 7 ? `Intensidad ${maxima}/10` : `Marcada ${dias} días en 2 semanas`,
    })
  }
  return out.sort((a, b) => b.maxima - a.maxima || b.veces - a.veces)
}

/** El calor de cada zona en una ventana: intensidad media ponderada por cuántas veces apareció (0..1). */
export function mapaDeCalor(registros: RegistroDolor[], desde: string, hasta: string) {
  const out: Record<string, { calor: number; veces: number; maxima: number; suma: number }> = {}
  for (const r of registros) {
    if (r.fecha < desde || r.fecha > hasta) continue
    const k = zonaId(r)
    const v = out[k] || (out[k] = { calor: 0, veces: 0, maxima: 0, suma: 0 })
    v.veces++; v.suma += r.intensidad; v.maxima = Math.max(v.maxima, r.intensidad)
  }
  for (const v of Object.values(out)) v.calor = Math.min(1, (v.suma / v.veces) / 10 * 0.75 + Math.min(v.veces, 6) / 6 * 0.25)
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { calor: v.calor, veces: v.veces, maxima: v.maxima }]))
}

/** Valida y normaliza lo que llega del alumno. Devuelve null si algo no cierra. */
export function parseCheckin(body: any): { sueno: number; energia: number; estres: number; animo: number; nota: string; dolores: Dolor[] } | null {
  const escala = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5
  if (!ESCALAS.every(e => escala(body?.[e.key]))) return null
  const dolores: Dolor[] = []
  const vistos = new Set<string>()
  for (const d of Array.isArray(body.dolores) ? body.dolores.slice(0, 20) : []) {
    const dolor: Dolor = {
      vista: d?.vista, zona: String(d?.zona || ''), lado: d?.lado === 'izq' || d?.lado === 'der' ? d.lado : null,
      intensidad: Number(d?.intensidad), tipo: TIPOS_DOLOR.includes(d?.tipo) ? d.tipo : 'molestia',
    }
    if (!zonaValida(dolor) || !Number.isInteger(dolor.intensidad) || dolor.intensidad < 1 || dolor.intensidad > 10) return null
    if (vistos.has(zonaId(dolor))) return null
    vistos.add(zonaId(dolor))
    dolores.push(dolor)
  }
  return {
    sueno: body.sueno, energia: body.energia, estres: body.estres, animo: body.animo,
    nota: String(body.nota || '').trim().slice(0, 500), dolores,
  }
}
