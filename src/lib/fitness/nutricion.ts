import { z } from 'zod'
import { fechaSchema, fotoSchema, edadEn } from './validacion.ts'
import { addDays } from '../localDate.ts'

// Nutrición: el valor está en el plan del profe y en cruzarlo con el entrenamiento. Todo lo que
// registra el cliente es una ESTIMACIÓN (porciones caseras, fotos) y así se muestra siempre.
export const MOMENTOS = ['desayuno', 'media_manana', 'almuerzo', 'merienda', 'pre_entreno', 'post_entreno', 'cena', 'colacion'] as const
export const ETIQUETA_MOMENTO: Record<typeof MOMENTOS[number], string> = {
  desayuno: 'Desayuno', media_manana: 'Media mañana', almuerzo: 'Almuerzo', merienda: 'Merienda',
  pre_entreno: 'Pre entreno', post_entreno: 'Post entreno', cena: 'Cena', colacion: 'Colación',
}
const g = (max: number) => z.number().min(0).max(max)
export const itemSchema = z.object({
  alimento_id: z.number().int().positive().nullable().default(null), nombre: z.string().trim().min(1).max(200),
  gramos: z.number().min(1).max(5000), kcal: g(10000), prot: g(1000), carb: g(1000), grasa: g(1000),
})
export type ItemNutri = z.infer<typeof itemSchema>
export const registroNutriSchema = z.object({
  fecha: fechaSchema, momento: z.enum(MOMENTOS), origen: z.enum(['manual', 'barras', 'foto']).default('manual'),
  foto_url: fotoSchema.default(''), items: z.array(itemSchema).min(1).max(40),
})
const objetivo = (max: number) => z.number().min(0).max(max).nullable().default(null)
export const comidaPlanSchema = z.object({
  momento: z.enum(MOMENTOS), titulo: z.string().trim().min(1).max(150), descripcion: z.string().max(2000).default(''),
  porciones: z.string().max(1000).default(''), foto_url: fotoSchema.default(''),
  alternativas: z.array(z.string().trim().min(1).max(300)).max(6).default([]),
  ingredientes: z.array(z.object({ nombre: z.string().trim().min(1).max(150), cantidad: z.number().positive().max(10000), unidad: z.enum(['g', 'ml', 'unidad']) })).max(40).default([]),
})
const objetivosSchema = z.object({ kcal_obj: objetivo(8000), prot_g: objetivo(600), carb_g: objetivo(1200), grasa_g: objetivo(400) })
export const planNutriSchema = z.object({
  desde: fechaSchema, hasta: fechaSchema.nullable().default(null),
  // Sin kcal ni macros el plan es una guía cualitativa: vale igual, y es lo indicado con menores.
  kcal_obj: objetivo(8000), prot_g: objetivo(600), carb_g: objetivo(1200), grasa_g: objetivo(400),
  // Objetivos de los días con entrenamiento (opcional). Los de arriba quedan para los de descanso.
  obj_entreno: objetivosSchema.nullable().default(null),
  guia: z.string().max(5000).default(''), comidas: z.array(comidaPlanSchema).max(16).default([]),
}).refine(p => !p.hasta || p.hasta >= p.desde, 'La fecha "hasta" es anterior a "desde"')
export type PlanNutri = z.infer<typeof planNutriSchema>
export type Objetivos = z.infer<typeof objetivosSchema>

/**
 * Objetivo que corresponde a un día. Si el plan tiene objetivos para días de entrenamiento y ese
 * día hay sesión, valen esos; si no, los generales. `tipo` dice cuál se usó, para mostrarlo.
 */
export function objetivoDelDia(plan: Objetivos & { obj_entreno?: Objetivos | null }, entrena: boolean): Objetivos & { tipo: 'entreno' | 'descanso' | 'unico' } {
  const base = { kcal_obj: plan.kcal_obj, prot_g: plan.prot_g, carb_g: plan.carb_g, grasa_g: plan.grasa_g }
  if (!plan.obj_entreno?.kcal_obj) return { ...base, tipo: 'unico' }
  return entrena ? { ...plan.obj_entreno, tipo: 'entreno' } : { ...base, tipo: 'descanso' }
}

export type Tip = { tipo: 'ok' | 'alerta' | 'info'; texto: string }
export const NIVELES_SCORE = [[85, 'Excelente'], [70, 'Muy bien'], [50, 'Mejorable'], [0, 'Lejos del plan']] as const
/**
 * Score 0–100 de cuánto se acercó el día al plan del profe. Pesa más llegar a la proteína y no
 * desviarse en calorías; carbohidratos y grasas suman menos. Sin registros o sin kcal objetivo no
 * hay score: no se puntúa un plan cualitativo. Los tips son relativos al plan, nunca consejos.
 */
export function scoreNutricional(t: { kcal: number; prot: number; carb: number; grasa: number }, o: Objetivos, hayRegistros: boolean): { score: number; nivel: string; tips: Tip[] } | null {
  if (!hayRegistros || !o.kcal_obj) return null
  const desvio = (v: number, obj: number, tolerancia: number) => Math.max(0, 1 - Math.abs(v - obj) / obj / tolerancia)
  const partes: [number, number][] = [[40, desvio(t.kcal, o.kcal_obj, 0.3)]]
  if (o.prot_g) partes.push([30, Math.min(1, t.prot / o.prot_g / 0.9)])
  if (o.carb_g) partes.push([15, desvio(t.carb, o.carb_g, 0.4)])
  if (o.grasa_g) partes.push([15, desvio(t.grasa, o.grasa_g, 0.4)])
  const peso = partes.reduce((s, [p]) => s + p, 0)
  const score = Math.round(partes.reduce((s, [p, v]) => s + p * v, 0) / peso * 100)
  const tips: Tip[] = []
  if (o.prot_g) tips.push(t.prot >= o.prot_g * 0.9 ? { tipo: 'ok', texto: 'Proteína en rango' } : { tipo: 'alerta', texto: `Te faltan ${Math.round(o.prot_g - t.prot)} g de proteína para tu objetivo` })
  const dk = Math.round(t.kcal - o.kcal_obj)
  if (dk > o.kcal_obj * 0.1) tips.push({ tipo: 'alerta', texto: `Te pasaste ${dk} kcal del objetivo` })
  else if (dk < -o.kcal_obj * 0.1) tips.push({ tipo: 'info', texto: `Te quedan ${-dk} kcal para tu objetivo` })
  else tips.push({ tipo: 'ok', texto: 'Calorías en rango' })
  for (const [k, obj, nombre] of [['carb', o.carb_g, 'Carbohidratos'], ['grasa', o.grasa_g, 'Grasas']] as const) {
    if (obj && t[k] > obj * 1.15) tips.push({ tipo: 'alerta', texto: `${nombre} por encima del plan (+${Math.round(t[k] - obj)} g)` })
  }
  return { score, nivel: NIVELES_SCORE.find(([min]) => score >= min)![1], tips }
}

export type Alimento = { id?: number; nombre: string; marca?: string | null; kcal: number; prot: number; carb: number; grasa: number; porciones?: { descripcion: string; gramos: number }[] }
const r1 = (n: number) => Math.round(n * 10) / 10
/** Los macros del alimento son por 100 g; la app solo multiplica. */
export function macrosDe(a: Pick<Alimento, 'kcal' | 'prot' | 'carb' | 'grasa'>, gramos: number) {
  const f = gramos / 100
  return { kcal: Math.round(a.kcal * f), prot: r1(a.prot * f), carb: r1(a.carb * f), grasa: r1(a.grasa * f) }
}
export function totales(items: Pick<ItemNutri, 'kcal' | 'prot' | 'carb' | 'grasa'>[]) {
  const t = items.reduce((s, i) => ({ kcal: s.kcal + i.kcal, prot: s.prot + i.prot, carb: s.carb + i.carb, grasa: s.grasa + i.grasa }), { kcal: 0, prot: 0, carb: 0, grasa: 0 })
  return { kcal: Math.round(t.kcal), prot: r1(t.prot), carb: r1(t.carb), grasa: r1(t.grasa) }
}

/** Dígito verificador de EAN-8/UPC-A/EAN-13/GTIN-14: descarta lecturas equivocadas de la cámara. */
export function codigoValido(codigo: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(codigo)) return false
  const d = codigo.split('').map(Number), control = d.pop()!
  const suma = d.reverse().reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - suma % 10) % 10 === control
}

/** Producto de Open Food Facts → alimento propio. Sin los cuatro macros no sirve y se descarta. */
export function alimentoDesdeOff(codigo: string, json: any): (Alimento & { codigo_barras: string }) | null {
  const p = json?.product, n = p?.nutriments
  if (json?.status === 0 || !p || !n) return null
  const kcal = n['energy-kcal_100g'] ?? (n['energy-kj_100g'] ?? n['energy_100g']) / 4.184
  const v = [kcal, n.proteins_100g, n.carbohydrates_100g, n.fat_100g].map(Number)
  if (v.some(x => !Number.isFinite(x) || x < 0)) return null
  const nombre = String(p.product_name_es || p.product_name || '').trim()
  if (!nombre) return null
  const porcion = Number(p.serving_quantity)
  return {
    codigo_barras: codigo, nombre: nombre.slice(0, 200), marca: String(p.brands || '').split(',')[0].trim().slice(0, 100) || null,
    kcal: Math.round(v[0]), prot: r1(v[1]), carb: r1(v[2]), grasa: r1(v[3]),
    porciones: porcion > 0 && porcion < 5000 ? [{ descripcion: `1 porción (${p.serving_size || `${porcion} g`})`, gramos: porcion }] : [],
  }
}

export const esMenor = (fechaNac: string | null, hoy: string) => { const e = edadEn(fechaNac, hoy); return e !== null && e < 18 }

export function planVigente<T extends { desde: string; hasta: string | null }>(planes: T[], fecha: string): T | null {
  return planes.filter(p => p.desde <= fecha && (!p.hasta || p.hasta >= fecha)).sort((a, b) => b.desde.localeCompare(a.desde))[0] || null
}

/**
 * Con menores el cliente no ve calorías, macros ni semáforos: solo el plan como guía. Los
 * números los ve el profe. Se aplica en el servidor para que no viajen al celu.
 */
export function paraCliente<T extends Record<string, any>>(dato: T, menor: boolean): T {
  if (!menor) return dato
  const limpio: any = Array.isArray(dato) ? [] : {}
  for (const [k, v] of Object.entries(dato)) {
    if (['kcal', 'prot', 'carb', 'grasa', 'kcal_obj', 'prot_g', 'carb_g', 'grasa_g', 'totales'].includes(k)) continue
    limpio[k] = v && typeof v === 'object' && !(typeof v === 'string') ? paraCliente(v, true) : v
  }
  return limpio
}

/** Semana del cliente día por día: lo que comió al lado de lo que entrenó. Lo que ninguna app de nutrición cruza. */
export function semanaCruzada(lunes: string, registros: { fecha: string; items: ItemNutri[] }[], sesiones: { fecha: string; ua: number; tonelaje: number; titulo?: string }[]) {
  return Array.from({ length: 7 }, (_, i) => {
    const fecha = addDays(lunes, i)
    const regs = registros.filter(r => r.fecha === fecha)
    const ses = sesiones.filter(s => s.fecha === fecha)
    return { fecha, registros: regs.length, ...totales(regs.flatMap(r => r.items)), ua: ses.reduce((t, s) => t + s.ua, 0), tonelaje: Math.round(ses.reduce((t, s) => t + s.tonelaje, 0)), entrenos: ses.map(s => s.titulo || 'Sesión') }
  })
}

/** Porcentaje del objetivo; null si el plan es cualitativo. */
export const pctObjetivo = (valor: number, obj: number | null) => obj ? Math.round(valor / obj * 100) : null

/**
 * Lo que más come en cada momento del día (registros del más nuevo al más viejo): hasta 6 por comida,
 * con la última cantidad que usó. Es la base de "Ver sugerencias" para repetir con un toque.
 */
export function sugerenciasFrecuentes(registros: { momento: string; items: ItemNutri[] }[]): Record<string, (ItemNutri & { veces: number })[]> {
  const porMomento = new Map<string, Map<string, ItemNutri & { veces: number }>>()
  for (const r of registros) {
    const m = porMomento.get(r.momento) ?? new Map(); porMomento.set(r.momento, m)
    for (const i of r.items) {
      const clave = i.alimento_id ? `id:${i.alimento_id}` : i.nombre.trim().toLowerCase()
      const previo = m.get(clave)
      if (previo) previo.veces++; else m.set(clave, { ...i, veces: 1 })
    }
  }
  return Object.fromEntries([...porMomento].map(([k, m]) => [k, [...m.values()].sort((a, b) => b.veces - a.veces).slice(0, 6)]))
}
