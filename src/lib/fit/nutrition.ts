// Nutrición (adaptado del Fitness de Wellness). El valor está en el plan del profe; todo lo que
// registra el alumno es una ESTIMACIÓN (porciones caseras) y así se muestra siempre.

export const MOMENTOS = ['desayuno', 'media_manana', 'almuerzo', 'merienda', 'pre_entreno', 'post_entreno', 'cena', 'colacion'] as const
export type Momento = typeof MOMENTOS[number]
export const ETIQUETA_MOMENTO: Record<Momento, string> = {
  desayuno: 'Desayuno', media_manana: 'Media mañana', almuerzo: 'Almuerzo', merienda: 'Merienda',
  pre_entreno: 'Pre entreno', post_entreno: 'Post entreno', cena: 'Cena', colacion: 'Colación',
}
export const ICONO_MOMENTO: Record<Momento, string> = {
  desayuno: '☕', media_manana: '🍎', almuerzo: '🍽️', merienda: '🧉', pre_entreno: '⚡', post_entreno: '🥤', cena: '🌙', colacion: '🥜',
}

export type ItemNutri = { alimento_id: string | null; nombre: string; gramos: number; kcal: number; prot: number; carb: number; grasa: number }
export type Objetivos = { kcal_obj: number | null; prot_g: number | null; carb_g: number | null; grasa_g: number | null }
export type ComidaPlan = { momento: Momento; titulo: string; descripcion: string; porciones: string; alternativas: string[]; ingredientes?: {nombre:string; cantidad:number; unidad:string}[] }
export type Alimento = { id: string; nombre: string; kcal: number; prot: number; carb: number; grasa: number; porciones: { descripcion: string; gramos: number }[]; propio?: boolean }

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

/** Objetivo del día: si el plan tiene objetivos para días de entrenamiento y ese día entrena, valen esos. */
export function objetivoDelDia(plan: Objetivos & { obj_entreno?: Objetivos | null }, entrena: boolean): Objetivos & { tipo: 'entreno' | 'descanso' | 'unico' } {
  const base = { kcal_obj: plan.kcal_obj, prot_g: plan.prot_g, carb_g: plan.carb_g, grasa_g: plan.grasa_g }
  if (!plan.obj_entreno?.kcal_obj) return { ...base, tipo: 'unico' }
  return entrena ? { ...plan.obj_entreno, tipo: 'entreno' } : { ...base, tipo: 'descanso' }
}

export type Tip = { tipo: 'ok' | 'alerta' | 'info'; texto: string }
const NIVELES_SCORE = [[85, 'Excelente'], [70, 'Muy bien'], [50, 'Mejorable'], [0, 'Lejos del plan']] as const

/**
 * Score 0–100 de cuánto se acercó el día al plan. Pesa más llegar a la proteína y no desviarse en
 * calorías. Sin registros o sin kcal objetivo no hay score.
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

/** Lo que más come en cada momento del día: hasta 6 por comida, para repetir con un toque. */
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
  return Object.fromEntries(Array.from(porMomento.entries()).map(([k, m]) => [k, Array.from(m.values()).sort((a, b) => b.veces - a.veces).slice(0, 6)]))
}

// ─── Calculadora de gasto (profe) ─────────────────────────────────────────────
export type DatosEnergia = { peso: number; altura: number; edad: number; sexo: 'masculino' | 'femenino'; actividad: number }
export const FACTORES_ACTIVIDAD = [
  [1.2, 'Sedentario'], [1.375, 'Ligero (1–3 días)'], [1.55, 'Moderado (3–5 días)'], [1.725, 'Alto (6–7 días)'], [1.9, 'Muy alto (doble turno)'],
] as const

// Mifflin–St Jeor (1990): https://pubmed.ncbi.nlm.nih.gov/2305711/
export function gastoEnergetico(d: DatosEnergia) {
  if (![d.peso, d.altura, d.edad, d.actividad].every(Number.isFinite) || d.peso < 25 || d.peso > 400 || d.altura < 100 || d.altura > 250 || d.edad < 14 || d.edad > 100 || d.actividad < 1.2 || d.actividad > 2.4) return null
  const reposo = 10 * d.peso + 6.25 * d.altura - 5 * d.edad + (d.sexo === 'masculino' ? 5 : -161)
  return { reposo: Math.round(reposo), total: Math.round(reposo * d.actividad) }
}

// ─── Test de nutrición del alumno (estilo Fitia) ──────────────────────────────
export const OBJETIVOS_NUTRI = ['perder', 'mantener', 'recomponer', 'ganar'] as const
export const ETIQUETA_OBJETIVO: Record<typeof OBJETIVOS_NUTRI[number], string> = {
  perder: 'Bajar grasa', mantener: 'Mantener mi peso', recomponer: 'Recomposición', ganar: 'Ganar masa muscular',
}
export const TRABAJOS = ['sentado', 'de_pie', 'caminando', 'pesado'] as const
export const ETIQUETA_TRABAJO: Record<typeof TRABAJOS[number], [string, string]> = {
  sentado: ['Mayormente sentado', 'Oficina, estudio, manejo'],
  de_pie: ['De pie buena parte del día', 'Comercio, docencia, atención'],
  caminando: ['Caminando o en movimiento', 'Repartos, salud, gastronomía'],
  pesado: ['Trabajo físico pesado', 'Construcción, carga, campo'],
}
const FACTOR_TRABAJO: Record<typeof TRABAJOS[number], number> = { sentado: 1.2, de_pie: 1.3, caminando: 1.42, pesado: 1.55 }
export const INTENSIDADES = ['suave', 'moderada', 'intensa'] as const
const MET: Record<typeof INTENSIDADES[number], number> = { suave: 4, moderada: 5.5, intensa: 7.5 }
export const RITMOS = ['suave', 'moderado', 'rapido'] as const
const KG_SEMANA = { perder: { suave: 0.25, moderado: 0.5, rapido: 0.75 }, ganar: { suave: 0.1, moderado: 0.25, rapido: 0.4 } } as const

export type TestNutri = {
  objetivo: typeof OBJETIVOS_NUTRI[number]; sexo: 'masculino' | 'femenino'; edad: number; altura: number; peso: number
  peso_objetivo: number | null; ritmo: typeof RITMOS[number]; trabajo: typeof TRABAJOS[number]
  entrenos_semana: number; minutos_entreno: number; intensidad: typeof INTENSIDADES[number]
  grasa_pct: number | null; comidas: number; snacks: number
}
export type MetaNutri = {
  reposo: number; mantenimiento: number; kcal: number; kcal_min: number; kcal_max: number
  prot_g: number; carb_g: number; grasa_g: number; formula: 'mifflin' | 'katch'
  kg_semana: number; fecha_meta: string | null; avisos: string[]
}

const enRango = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
const opcion = <T extends readonly string[]>(v: unknown, xs: T, def?: T[number]): T[number] | null =>
  xs.includes(v as string) ? v as T[number] : def ?? null

/** Valida las respuestas del test. Devuelve null si falta algo o está fuera de rango. */
export function parseTest(b: any): TestNutri | null {
  const objetivo = opcion(b?.objetivo, OBJETIVOS_NUTRI), trabajo = opcion(b?.trabajo, TRABAJOS)
  const sexo = b?.sexo === 'masculino' || b?.sexo === 'femenino' ? b.sexo : null
  if (!objetivo || !trabajo || !sexo) return null
  if (!enRango(b.edad, 14, 100) || !enRango(b.altura, 120, 230) || !enRango(b.peso, 30, 300) || !enRango(b.entrenos_semana, 0, 14)) return null
  return {
    objetivo, sexo, trabajo, edad: Math.round(b.edad), altura: b.altura, peso: b.peso,
    peso_objetivo: enRango(b.peso_objetivo, 30, 300) ? b.peso_objetivo : null,
    ritmo: opcion(b.ritmo, RITMOS, 'moderado')!, entrenos_semana: Math.round(b.entrenos_semana),
    minutos_entreno: enRango(b.minutos_entreno, 15, 240) ? Math.round(b.minutos_entreno) : 60,
    intensidad: opcion(b.intensidad, INTENSIDADES, 'moderada')!,
    grasa_pct: enRango(b.grasa_pct, 3, 60) ? b.grasa_pct : null,
    comidas: enRango(b.comidas, 2, 4) ? Math.round(b.comidas) : 3, snacks: enRango(b.snacks, 0, 2) ? Math.round(b.snacks) : 1,
  }
}

const a10 = (n: number) => Math.round(n / 10) * 10
const sumarDias = (fecha: string, dias: number) => {
  const d = new Date(`${fecha}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10)
}

/**
 * Franja de calorías y macros a partir del test.
 * - Reposo: Katch–McArdle si sabe su % de grasa, si no Mifflin–St Jeor.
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

  const imc = t.peso / (t.altura / 100) ** 2
  const pesoRef = katch ? Math.min(t.peso, magra / 0.8) : imc > 30 ? 25 * (t.altura / 100) ** 2 : t.peso
  const prot = Math.round(pesoRef * { perder: 2.0, recomponer: 2.0, ganar: 1.8, mantener: 1.6 }[t.objetivo])
  let grasa = Math.max(kcal * 0.27 / 9, t.peso * 0.6)
  let carb = (kcal - prot * 4 - grasa * 9) / 4
  if (carb < 50) { grasa = Math.max(t.peso * 0.5, (kcal - prot * 4 - 200) / 9); carb = Math.max(0, (kcal - prot * 4 - grasa * 9) / 4) }

  let fecha_meta: string | null = null
  const haciaMeta = t.peso_objetivo !== null && (t.objetivo === 'perder' ? t.peso_objetivo < t.peso : t.objetivo === 'ganar' && t.peso_objetivo > t.peso)
  if (haciaMeta && kgSemana > 0) fecha_meta = sumarDias(hoy, Math.ceil(Math.abs(t.peso - t.peso_objetivo!) / kgSemana * 7))
  if (t.peso_objetivo && t.objetivo === 'perder' && t.peso_objetivo / (t.altura / 100) ** 2 < 18.5) avisos.push('Tu peso objetivo queda por debajo de un IMC saludable (18,5). Hablalo con tu profe.')
  if (imc < 18.5 && t.objetivo === 'perder') avisos.push('Tu IMC ya está bajo: bajar de peso no es recomendable. Consultalo con tu profe o un nutricionista.')

  return {
    reposo: Math.round(reposo), mantenimiento: a10(mantenimiento), kcal: a10(kcal),
    kcal_min: a10(kcal * 0.95), kcal_max: a10(kcal * 1.05),
    prot_g: prot, carb_g: Math.round(carb), grasa_g: Math.round(grasa), formula: katch ? 'katch' : 'mifflin',
    kg_semana: Math.round(kgSemana * 100) / 100, fecha_meta, avisos,
  }
}

const ORDEN: Momento[] = [...MOMENTOS]
/** Comidas del día según el test: 2 a 4 principales y hasta 2 snacks, en orden horario. */
export function momentosDelDia(comidas = 3, snacks = 1): Momento[] {
  const principales: Momento[] = comidas >= 4 ? ['desayuno', 'almuerzo', 'merienda', 'cena'] : comidas === 3 ? ['desayuno', 'almuerzo', 'cena'] : ['almuerzo', 'cena']
  const extra = (comidas >= 4 ? ['media_manana', 'colacion'] : ['media_manana', 'merienda']).slice(0, snacks) as Momento[]
  return ORDEN.filter(m => principales.includes(m) || extra.includes(m))
}
export const conRegistrados = (base: Momento[], registrados: string[]) => ORDEN.filter(m => base.includes(m) || registrados.includes(m))

/** Pasos ya contados en la actividad del test: solo los que pasan esta base suman calorías. */
const PASOS_BASE: Record<typeof TRABAJOS[number], number> = { sentado: 5000, de_pie: 7500, caminando: 10000, pesado: 12000 }
export function kcalPorPasos(pasos: number | null | undefined, t: Pick<TestNutri, 'peso' | 'trabajo'> | null | undefined): number {
  if (!pasos || pasos <= 0 || !t) return 0
  return Math.round(Math.max(0, pasos - PASOS_BASE[t.trabajo]) * t.peso * 0.0005)
}

// ─── Validación de lo que llega del cliente ───────────────────────────────────
const num = (v: unknown, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max

export function parseItems(xs: unknown): ItemNutri[] | null {
  if (!Array.isArray(xs) || xs.length === 0 || xs.length > 40) return null
  const out: ItemNutri[] = []
  for (const i of xs as any[]) {
    const nombre = String(i?.nombre || '').trim().slice(0, 200)
    if (!nombre || !num(i?.gramos, 5000) || i.gramos < 1 || !num(i?.kcal, 10000) || !num(i?.prot, 1000) || !num(i?.carb, 1000) || !num(i?.grasa, 1000)) return null
    out.push({ alimento_id: i.alimento_id ? String(i.alimento_id).slice(0, 40) : null, nombre, gramos: i.gramos, kcal: i.kcal, prot: i.prot, carb: i.carb, grasa: i.grasa })
  }
  return out
}

export function parseComidas(xs: unknown): ComidaPlan[] | null {
  if (!Array.isArray(xs) || xs.length > 16) return null
  const out: ComidaPlan[] = []
  for (const c of xs as any[]) {
    if (!MOMENTOS.includes(c?.momento)) return null
    const titulo = String(c.titulo || '').trim().slice(0, 150)
    if (!titulo) return null
    out.push({
      momento: c.momento, titulo,
      descripcion: String(c.descripcion || '').slice(0, 2000),
      porciones: String(c.porciones || '').slice(0, 1000),
      ingredientes: (Array.isArray(c.ingredientes) ? c.ingredientes : []).slice(0,50).map((x:any) => ({nombre:String(x.nombre || '').trim().slice(0,150), cantidad:Number(x.cantidad), unidad:String(x.unidad || '').trim().slice(0,30)})).filter((x:any) => x.nombre && x.unidad && Number.isFinite(x.cantidad) && x.cantidad>0 && x.cantidad<=100000),
      alternativas: (Array.isArray(c.alternativas) ? c.alternativas : []).map((a: any) => String(a).trim().slice(0, 300)).filter(Boolean).slice(0, 6),
    })
  }
  return out
}
