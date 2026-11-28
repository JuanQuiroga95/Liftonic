import { z } from 'zod'
import { addDays } from '../localDate.ts'
import type { MOMENTOS } from './nutricion.ts'

// Test de nutrición que hace el cliente al entrar a Nutrición (estilo Fitia): con sus respuestas se
// arma una franja de calorías y macros. Es una referencia para adultos; el plan del profe manda.
export const OBJETIVOS_NUTRI = ['perder', 'mantener', 'recomponer', 'ganar'] as const
export const ETIQUETA_OBJETIVO: Record<typeof OBJETIVOS_NUTRI[number], string> = {
  perder: 'Bajar grasa', mantener: 'Mantener mi peso', recomponer: 'Recomposición', ganar: 'Ganar masa muscular',
}
export const TRABAJOS = ['sentado', 'de_pie', 'caminando', 'pesado'] as const
export const ETIQUETA_TRABAJO: Record<typeof TRABAJOS[number], [string, string]> = {
  sentado: ['Mayormente sentado', 'Oficina, estudio, manejo'],
  de_pie: ['De pie buena parte del día', 'Comercio, docencia, atención al público'],
  caminando: ['Caminando o en movimiento', 'Repartos, salud, gastronomía'],
  pesado: ['Trabajo físico pesado', 'Construcción, carga, campo'],
}
/** Actividad diaria sin contar el entrenamiento (NEAT), como factor sobre el reposo. */
const FACTOR_TRABAJO: Record<typeof TRABAJOS[number], number> = { sentado: 1.2, de_pie: 1.3, caminando: 1.42, pesado: 1.55 }
export const INTENSIDADES = ['suave', 'moderada', 'intensa'] as const
/** MET aproximados de una sesión (Compendium of Physical Activities), de suave a intensa. */
const MET: Record<typeof INTENSIDADES[number], number> = { suave: 4, moderada: 5.5, intensa: 7.5 }
export const RITMOS = ['suave', 'moderado', 'rapido'] as const
/** kg por semana. Ganar va más lento: el músculo no se construye a la velocidad que se pierde grasa. */
export const KG_SEMANA = { perder: { suave: 0.25, moderado: 0.5, rapido: 0.75 }, ganar: { suave: 0.1, moderado: 0.25, rapido: 0.4 } } as const
export const DIETAS = ['omnivora', 'vegetariana', 'vegana', 'pescetariana'] as const
export const ETIQUETA_DIETA: Record<typeof DIETAS[number], string> = { omnivora: 'Como de todo', vegetariana: 'Vegetariana', vegana: 'Vegana', pescetariana: 'Pescetariana' }
export const RESTRICCIONES = ['sin_tacc', 'sin_lactosa', 'sin_frutos_secos', 'sin_mariscos'] as const
export const ETIQUETA_RESTRICCION: Record<typeof RESTRICCIONES[number], string> = { sin_tacc: 'Sin TACC', sin_lactosa: 'Sin lactosa', sin_frutos_secos: 'Sin frutos secos', sin_mariscos: 'Sin mariscos' }

const peso = z.number().min(30).max(300)
export const testNutriSchema = z.object({
  objetivo: z.enum(OBJETIVOS_NUTRI), sexo: z.enum(['masculino', 'femenino']),
  edad: z.number().int().min(18).max(100), altura: z.number().min(120).max(230), peso,
  peso_objetivo: peso.nullable().default(null), ritmo: z.enum(RITMOS).default('moderado'),
  trabajo: z.enum(TRABAJOS), entrenos_semana: z.number().int().min(0).max(14), minutos_entreno: z.number().int().min(15).max(240).default(60),
  intensidad: z.enum(INTENSIDADES).default('moderada'), grasa_pct: z.number().min(3).max(60).nullable().default(null),
  comidas: z.number().int().min(2).max(4).default(3), snacks: z.number().int().min(0).max(2).default(1),
  dieta: z.enum(DIETAS).default('omnivora'), restricciones: z.array(z.enum(RESTRICCIONES)).max(RESTRICCIONES.length).default([]),
})
export type TestNutri = z.infer<typeof testNutriSchema>

export type MetaNutri = {
  reposo: number; mantenimiento: number; kcal: number; kcal_min: number; kcal_max: number
  prot_g: number; carb_g: number; grasa_g: number; formula: 'mifflin' | 'katch'
  kg_semana: number; fecha_meta: string | null; avisos: string[]
}
const a10 = (n: number) => Math.round(n / 10) * 10

/**
 * Franja de calorías y macros a partir del test.
 * - Reposo: Katch–McArdle si sabe su % de grasa (más preciso en gente entrenada), si no Mifflin–St Jeor.
 * - Mantenimiento: reposo × actividad diaria + el gasto neto de sus entrenamientos (MET − 1).
 * - Objetivo: déficit o superávit por el ritmo elegido (7700 kcal ≈ 1 kg), con topes de seguridad.
 * - Macros: proteína por kg (más alta en déficit), grasas ~27 % con piso de 0,6 g/kg, el resto carbohidratos.
 */
export function calcularMeta(t: TestNutri, hoy: string): MetaNutri {
  const avisos: string[] = []
  const katch = t.grasa_pct !== null
  const magra = katch ? t.peso * (1 - t.grasa_pct! / 100) : 0
  const reposo = katch ? 370 + 21.6 * magra : 10 * t.peso + 6.25 * t.altura - 5 * t.edad + (t.sexo === 'masculino' ? 5 : -161)
  const entrenoDia = t.entrenos_semana * t.peso * (MET[t.intensidad] - 1) * (t.minutos_entreno / 60) / 7
  const mantenimiento = reposo * FACTOR_TRABAJO[t.trabajo] + entrenoDia

  let kcal = mantenimiento, kgSemana = 0
  if (t.objetivo === 'perder') {
    kgSemana = KG_SEMANA.perder[t.ritmo]
    let deficit = kgSemana * 7700 / 7
    if (deficit > mantenimiento * 0.25) { deficit = mantenimiento * 0.25; kgSemana = deficit * 7 / 7700; avisos.push('Ajustamos el ritmo para que el déficit no pase el 25 % de tu gasto: más rápido cuesta sostenerlo y se pierde músculo.') }
    kcal = mantenimiento - deficit
    const piso = Math.max(reposo, t.sexo === 'masculino' ? 1500 : 1200)
    if (kcal < piso) { kcal = piso; kgSemana = Math.max(0, (mantenimiento - piso) * 7 / 7700); avisos.push('No bajamos de tu gasto en reposo: por debajo de eso no es recomendable sin seguimiento profesional.') }
  } else if (t.objetivo === 'ganar') {
    kgSemana = KG_SEMANA.ganar[t.ritmo]
    kcal = mantenimiento + Math.min(kgSemana * 7700 / 7, mantenimiento * 0.15)
  } else if (t.objetivo === 'recomponer') kcal = mantenimiento * 0.92

  // Con sobrepeso marcado la proteína va sobre un peso de referencia (IMC 25), no sobre el total.
  const imc = t.peso / (t.altura / 100) ** 2
  const pesoRef = katch ? Math.min(t.peso, magra / 0.8) : imc > 30 ? 25 * (t.altura / 100) ** 2 : t.peso
  const prot = Math.round(pesoRef * { perder: 2.0, recomponer: 2.0, ganar: 1.8, mantener: 1.6 }[t.objetivo])
  let grasa = Math.max(kcal * 0.27 / 9, t.peso * 0.6)
  let carb = (kcal - prot * 4 - grasa * 9) / 4
  if (carb < 50) { grasa = Math.max(t.peso * 0.5, (kcal - prot * 4 - 200) / 9); carb = Math.max(0, (kcal - prot * 4 - grasa * 9) / 4) }

  let fecha_meta: string | null = null
  const haciaMeta = t.peso_objetivo !== null && (t.objetivo === 'perder' ? t.peso_objetivo < t.peso : t.objetivo === 'ganar' && t.peso_objetivo > t.peso)
  if (haciaMeta && kgSemana > 0) fecha_meta = addDays(hoy, Math.ceil(Math.abs(t.peso - t.peso_objetivo!) / kgSemana * 7))
  if (t.peso_objetivo && t.objetivo === 'perder' && t.peso_objetivo / (t.altura / 100) ** 2 < 18.5) avisos.push('Tu peso objetivo queda por debajo de un IMC saludable (18,5). Hablalo con tu profe.')
  if (imc < 18.5 && t.objetivo === 'perder') avisos.push('Tu IMC ya está bajo: bajar de peso no es recomendable. Consultalo con tu profe o un nutricionista.')

  return {
    reposo: Math.round(reposo), mantenimiento: a10(mantenimiento), kcal: a10(kcal),
    // La franja: ±5 % alrededor del objetivo. Un día dentro de la franja es un día bien hecho.
    kcal_min: a10(kcal * 0.95), kcal_max: a10(kcal * 1.05),
    prot_g: prot, carb_g: Math.round(carb), grasa_g: Math.round(grasa), formula: katch ? 'katch' : 'mifflin',
    kg_semana: Math.round(kgSemana * 100) / 100, fecha_meta, avisos,
  }
}

type Momento = typeof MOMENTOS[number]
const ORDEN: Momento[] = ['desayuno', 'media_manana', 'almuerzo', 'merienda', 'pre_entreno', 'post_entreno', 'cena', 'colacion']
/** Comidas del día según el test: 2 a 4 principales y hasta 2 snacks, en orden horario. */
export function momentosDelDia(comidas = 3, snacks = 1): Momento[] {
  const principales: Momento[] = comidas >= 4 ? ['desayuno', 'almuerzo', 'merienda', 'cena'] : comidas === 3 ? ['desayuno', 'almuerzo', 'cena'] : ['almuerzo', 'cena']
  const extra = (comidas >= 4 ? ['media_manana', 'colacion'] : ['media_manana', 'merienda']).slice(0, snacks) as Momento[]
  return ORDEN.filter(m => principales.includes(m) || extra.includes(m))
}
/** Si registró algo en un momento que no está en su día (ej. pre entreno), igual se muestra. */
export const conRegistrados = (base: Momento[], registrados: string[]) => ORDEN.filter(m => base.includes(m) || registrados.includes(m))

/** Reparto orientativo de las kcal entre las comidas: los snacks pesan menos que las principales. */
export function repartoComidas(momentos: Momento[], kcal: number): Record<string, number> {
  const snacks = ['media_manana', 'colacion', 'pre_entreno', 'post_entreno']
  const pesos = momentos.map(m => snacks.includes(m) || (m === 'merienda' && !momentos.includes('desayuno')) ? 0.45 : m === 'desayuno' || m === 'merienda' ? 0.8 : 1.2)
  const total = pesos.reduce((s, p) => s + p, 0)
  return Object.fromEntries(momentos.map((m, i) => [m, a10(kcal * pesos[i] / total)]))
}

/**
 * Pasos que ya están contados en la actividad diaria del test: solo los que pasan esta base suman
 * calorías, así no se cuenta dos veces lo que el factor de actividad ya incluye.
 */
export const PASOS_BASE: Record<typeof TRABAJOS[number], number> = { sentado: 5000, de_pie: 7500, caminando: 10000, pesado: 12000 }
/** Caminar gasta ~0,5 kcal por kg cada 1000 pasos (≈0,04 kcal/paso a 80 kg). */
export function kcalPorPasos(pasos: number | null | undefined, t: Pick<TestNutri, 'peso' | 'trabajo'>): number {
  if (!pasos || pasos <= 0) return 0
  return Math.round(Math.max(0, pasos - PASOS_BASE[t.trabajo]) * t.peso * 0.0005)
}
/**
 * Objetivo del día con los pasos cargados. Solo se ajusta un objetivo que salió del test (el del profe
 * ya tiene su criterio). Las kcal extra van a carbohidratos, que es lo que pide la actividad.
 * Sin pasos cargados queda igual: se usa la actividad habitual del test.
 */
export function conPasos<O extends { kcal_obj: number | null; carb_g: number | null; tipo?: string; kcal_min?: number; kcal_max?: number }>(o: O, pasos: number | null | undefined, t: Pick<TestNutri, 'peso' | 'trabajo'> | null | undefined): O & { extra_pasos: number } {
  const extra = o.tipo === 'test' && o.kcal_obj && t ? kcalPorPasos(pasos, t) : 0
  if (!extra) return { ...o, extra_pasos: 0 }
  return {
    ...o, extra_pasos: extra, kcal_obj: o.kcal_obj! + extra, carb_g: o.carb_g === null ? null : o.carb_g + Math.round(extra / 4),
    ...(o.kcal_min !== undefined && { kcal_min: o.kcal_min + extra }), ...(o.kcal_max !== undefined && { kcal_max: o.kcal_max + extra }),
  }
}
export const pasosSchema = z.number().int().min(0).max(100000)
