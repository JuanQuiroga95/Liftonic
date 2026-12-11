import { z } from 'zod'

export function fechaValida(fecha: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(fecha) && !isNaN(Date.parse(fecha)) && new Date(fecha).toISOString().slice(0, 10) === fecha
}
export function edadEn(fechaNac: string | null, hoy: string): number | null {
  if (!fechaNac || !fechaValida(fechaNac) || !fechaValida(hoy) || fechaNac > hoy) return null
  return Number(hoy.slice(0, 4)) - Number(fechaNac.slice(0, 4)) - (hoy.slice(5) < fechaNac.slice(5) ? 1 : 0)
}
export const fechaSchema = z.string().refine(fechaValida, 'Fecha inválida')
export const idSchema = z.coerce.number().int().positive().safe()
export const planMesesSchema = z.number().refine(v => [0, 1, 2, 3, 6].includes(v), 'Duración de plan inválida')
export const fotoSchema = z.string().max(3_400_000).refine(v => !v || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v), 'Foto inválida')
export const clienteSchema = z.object({
  nombre: z.string().trim().min(1).max(100), usuario: z.string().regex(/^[a-zA-Z0-9_.@-]{3,50}$/),
  password: z.preprocess(v => v === '' ? undefined : v, z.string().min(8).max(72).optional()), fecha_nac: z.union([fechaSchema, z.literal(''), z.null()]).optional().transform(v => v || null),
  sexo: z.string().max(30).default(''), objetivo: z.string().max(2000).default(''),
  telefono: z.string().max(40).default(''), foto_url: z.union([fotoSchema, z.string().url().refine(v => v.startsWith('https:'), 'URL de foto inválida'), z.null()]).optional().transform(v => v || ''),
  deporte: z.string().trim().max(100).default(''), club: z.string().trim().max(150).default(''), club_foto_url: fotoSchema.default(''),
  plan_inicio: z.union([fechaSchema, z.literal(''), z.null()]).transform(v => v || null).optional(),
  plan_meses: planMesesSchema.optional(),
  plan_vence: z.union([fechaSchema, z.literal(''), z.null()]).transform(v => v || null).optional(),
  notas_privadas: z.string().max(10000).default(''), activo: z.boolean().default(true),
}).refine(v => (v.plan_inicio === undefined) === (v.plan_vence === undefined), { message: 'Enviá las dos fechas del plan, aunque estén vacías.', path: ['plan_vence'] })
  .refine(v => !v.plan_inicio || !v.plan_vence || v.plan_vence >= v.plan_inicio, { message: 'El vencimiento no puede ser anterior al inicio del plan.', path: ['plan_vence'] })
export const MUSCULOS = ['Pecho', 'Espalda', 'Deltoides', 'Bíceps', 'Tríceps', 'Cuádriceps', 'Isquiotibiales', 'Glúteos', 'Gemelos', 'Abdominales', 'Aductores', 'Antebrazos', 'Cuerpo completo'] as const
export const PATRONES = ['empuje', 'tirón', 'bisagra', 'sentadilla', 'zancada', 'rotación', 'locomoción', 'estabilización', 'otro'] as const
/** El patrón tal como se muestra: en la base va en minúscula, en pantalla con mayúscula. */
export const etiquetaPatron = (p: string) => p ? p[0].toUpperCase() + p.slice(1) : p
export const ejercicioSchema = z.object({
  nombre: z.string().trim().min(2).max(200), grupo_muscular_principal: z.enum(MUSCULOS),
  grupos_secundarios: z.array(z.enum(MUSCULOS)).max(12).default([]), patron: z.enum(PATRONES).default('otro'),
  equipamiento: z.string().trim().max(100).default(''), unilateral: z.boolean().default(false),
  // Dominadas o fondos con contrapeso: lo que se carga es la ayuda (src/lib/fit/seriesExtra.ts).
  asistido: z.boolean().default(false),
  descripcion: z.string().max(5000).default(''), objetivo: z.string().trim().max(300).default(''), video_url: z.string().max(2000).default(''),
  video_tipo: z.enum(['LINK', 'UPLOAD']).default('LINK'),
})
export function nombreNormalizado(nombre: string): string {
  return nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ')
}
export function linkVideoValido(valor: string): boolean {
  try { const u = new URL(valor); return u.protocol === 'https:' && ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'instagram.com', 'www.instagram.com'].includes(u.hostname) && !u.username && !u.password } catch { return false }
}
