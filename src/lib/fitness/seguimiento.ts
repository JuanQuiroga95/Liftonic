import { z } from 'zod'
import { fechaSchema } from './validacion.ts'
export const habitosSchema = z.object({ fecha: fechaSchema, vasos: z.number().int().min(0).max(50), sueno: z.number().min(0).max(24).nullable() })
export const mensajeSchema = z.object({ texto: z.string().trim().min(1).max(2000) })
