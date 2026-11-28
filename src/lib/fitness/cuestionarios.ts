import { z } from 'zod'

// ─── Cuestionarios del profe ──────────────────────────────────────────────────
// El profe arma sus preguntas, las manda a uno o varios clientes y ve las
// respuestas en el tiempo. Cada envío es una vez: el mismo cuestionario mandado
// cada semana arma la serie de cada cliente.

export const TIPOS_PREGUNTA = ['escala', 'sino', 'opcion', 'numero', 'texto'] as const
export type TipoPregunta = typeof TIPOS_PREGUNTA[number]
export const ETIQUETA_TIPO: Record<TipoPregunta, { label: string; icono: string }> = {
  escala: { label: 'Escala', icono: '📊' }, sino: { label: 'Sí / No', icono: '✅' }, opcion: { label: 'Opción múltiple', icono: '🔘' },
  numero: { label: 'Número', icono: '🔢' }, texto: { label: 'Texto libre', icono: '✍️' },
}

export const preguntaSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{1,12}$/),
  tipo: z.enum(TIPOS_PREGUNTA),
  texto: z.string().trim().min(2).max(240),
  ayuda: z.string().trim().max(240).default(''),
  requerida: z.boolean().default(true),
  min: z.number().int().min(0).max(10).default(1),
  max: z.number().int().min(1).max(10).default(5),
  extremos: z.tuple([z.string().max(30), z.string().max(30)]).default(['', '']),
  opciones: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
  unidad: z.string().trim().max(15).default(''),
}).superRefine((p, ctx) => {
  if (p.tipo === 'escala' && p.max <= p.min) ctx.addIssue({ code: 'custom', message: 'La escala necesita un máximo mayor que el mínimo' })
  if (p.tipo === 'opcion' && p.opciones.length < 2) ctx.addIssue({ code: 'custom', message: 'Una pregunta de opción necesita al menos dos opciones' })
})
export type Pregunta = z.infer<typeof preguntaSchema>

export const cuestionarioSchema = z.object({
  titulo: z.string().trim().min(2).max(150),
  descripcion: z.string().trim().max(1000).default(''),
  preguntas: z.array(preguntaSchema).min(1).max(30),
}).refine(c => new Set(c.preguntas.map(p => p.id)).size === c.preguntas.length, 'Dos preguntas con el mismo id')
export type Cuestionario = z.infer<typeof cuestionarioSchema>

export type Respuesta = number | boolean | string | null
/** Valida las respuestas contra las preguntas: tipo, rango y obligatorias. Devuelve solo lo que corresponde. */
export function validarRespuestas(preguntas: Pregunta[], respuestas: Record<string, unknown>): Record<string, Respuesta> {
  const out: Record<string, Respuesta> = {}
  for (const p of preguntas) {
    const v = respuestas?.[p.id]
    const vacia = v === undefined || v === null || v === ''
    if (vacia) { if (p.requerida) throw new Error(`Falta responder: «${p.texto}»`); out[p.id] = null; continue }
    if (p.tipo === 'escala') {
      const n = Number(v); if (!Number.isInteger(n) || n < p.min || n > p.max) throw new Error(`«${p.texto}» va de ${p.min} a ${p.max}`)
      out[p.id] = n
    } else if (p.tipo === 'numero') {
      const n = Number(v); if (!Number.isFinite(n) || Math.abs(n) > 1e6) throw new Error(`«${p.texto}» tiene que ser un número`)
      out[p.id] = n
    } else if (p.tipo === 'sino') {
      if (typeof v !== 'boolean') throw new Error(`«${p.texto}» es sí o no`)
      out[p.id] = v
    } else if (p.tipo === 'opcion') {
      if (typeof v !== 'string' || !p.opciones.includes(v)) throw new Error(`Elegí una de las opciones de «${p.texto}»`)
      out[p.id] = v
    } else {
      out[p.id] = String(v).trim().slice(0, 1000)
    }
  }
  return out
}

export type EnvioRespondido = { cliente_id: number; cliente: string; respondido_at: string; respuestas: Record<string, Respuesta> }
export type ResumenPregunta =
  | { tipo: 'escala' | 'numero'; promedio: number | null; serie: { fecha: string; promedio: number }[]; porCliente: { cliente: string; ultimo: number; cambio: number | null }[]; distribucion?: number[] }
  | { tipo: 'sino'; si: number; no: number; pctSi: number | null }
  | { tipo: 'opcion'; conteo: { opcion: string; n: number }[] }
  | { tipo: 'texto'; ultimas: { cliente: string; fecha: string; texto: string }[] }

/** Lo que dicen las respuestas, pregunta por pregunta: lo que se dibuja en Resultados. */
export function resumenRespuestas(preguntas: Pregunta[], envios: EnvioRespondido[]): Record<string, ResumenPregunta> {
  const orden = [...envios].sort((a, b) => a.respondido_at.localeCompare(b.respondido_at))
  const out: Record<string, ResumenPregunta> = {}
  for (const p of preguntas) {
    const con = orden.map(e => ({ e, v: e.respuestas?.[p.id] })).filter(x => x.v !== null && x.v !== undefined && x.v !== '')
    if (p.tipo === 'escala' || p.tipo === 'numero') {
      const nums = con.map(x => ({ ...x, v: Number(x.v) })).filter(x => Number.isFinite(x.v))
      const porFecha = new Map<string, number[]>()
      for (const x of nums) { const f = x.e.respondido_at.slice(0, 10); porFecha.set(f, [...(porFecha.get(f) || []), x.v]) }
      const porCliente = new Map<string, number[]>()
      for (const x of nums) porCliente.set(x.e.cliente, [...(porCliente.get(x.e.cliente) || []), x.v])
      const media = (xs: number[]) => Math.round(xs.reduce((s, v) => s + v, 0) / xs.length * 10) / 10
      out[p.id] = {
        tipo: p.tipo, promedio: nums.length ? media(nums.map(x => x.v)) : null,
        serie: Array.from(porFecha.entries()).map(([fecha, vs]) => ({ fecha, promedio: media(vs) })),
        porCliente: Array.from(porCliente.entries()).map(([cliente, vs]) => ({ cliente, ultimo: vs.at(-1)!, cambio: vs.length > 1 ? Math.round((vs.at(-1)! - vs.at(-2)!) * 10) / 10 : null })),
        ...(p.tipo === 'escala' ? { distribucion: Array.from({ length: p.max - p.min + 1 }, (_, i) => nums.filter(x => x.v === p.min + i).length) } : {}),
      }
    } else if (p.tipo === 'sino') {
      const si = con.filter(x => x.v === true).length, no = con.filter(x => x.v === false).length
      out[p.id] = { tipo: 'sino', si, no, pctSi: si + no ? Math.round(si / (si + no) * 100) : null }
    } else if (p.tipo === 'opcion') {
      out[p.id] = { tipo: 'opcion', conteo: p.opciones.map(o => ({ opcion: o, n: con.filter(x => x.v === o).length })) }
    } else {
      out[p.id] = { tipo: 'texto', ultimas: con.slice(-8).reverse().map(x => ({ cliente: x.e.cliente, fecha: x.e.respondido_at.slice(0, 10), texto: String(x.v) })) }
    }
  }
  return out
}

// Para arrancar: cuestionarios armados que el profe copia y adapta.
const P = (id: string, tipo: TipoPregunta, texto: string, extra: Partial<Pregunta> = {}): Pregunta =>
  ({ id, tipo, texto, ayuda: '', requerida: true, min: 1, max: 5, extremos: ['', ''], opciones: [], unidad: '', ...extra })
export const CUESTIONARIOS_SUGERIDOS: Cuestionario[] = [
  { titulo: 'Cierre de semana', descripcion: 'Cómo te fue esta semana: dos minutos y me ayuda a ajustar la próxima.', preguntas: [
    P('p1', 'escala', '¿Cómo sentiste la carga de entrenamiento?', { max: 10, extremos: ['Muy liviana', 'Muy pesada'] }),
    P('p2', 'escala', '¿Cómo dormiste en general?', { extremos: ['Muy mal', 'Excelente'] }),
    P('p3', 'sino', '¿Pudiste hacer todas las sesiones?'),
    P('p4', 'opcion', '¿Qué fue lo más difícil?', { opciones: ['El tiempo', 'El cansancio', 'Alguna molestia', 'La motivación', 'Nada en especial'] }),
    P('p5', 'texto', '¿Algo que quieras contarme?', { requerida: false }),
  ] },
  { titulo: 'Adherencia a la alimentación', descripcion: 'Cómo viene el plan de comidas.', preguntas: [
    P('p1', 'escala', '¿Cuánto pudiste seguir el plan esta semana?', { max: 10, extremos: ['Nada', 'Todo'] }),
    P('p2', 'numero', '¿Cuántas comidas por fuera del plan hiciste?', { unidad: 'comidas' }),
    P('p3', 'escala', '¿Cómo estuvo tu nivel de hambre?', { extremos: ['Mucha hambre', 'Saciado'] }),
    P('p4', 'sino', '¿Tomaste al menos 2 litros de agua por día?'),
    P('p5', 'texto', '¿Qué te costó más?', { requerida: false }),
  ] },
  { titulo: 'Dolor post-entreno', descripcion: 'Para seguir de cerca una molestia.', preguntas: [
    P('p1', 'escala', '¿Cuánto dolor sentiste después de entrenar?', { min: 0, max: 10, extremos: ['Nada', 'Insoportable'] }),
    P('p2', 'opcion', '¿Cuándo aparece?', { opciones: ['Durante el ejercicio', 'Después', 'Al día siguiente', 'Todo el tiempo'] }),
    P('p3', 'sino', '¿Te limita en la vida diaria?'),
    P('p4', 'texto', '¿En qué ejercicio lo notás más?', { requerida: false }),
  ] },
]
