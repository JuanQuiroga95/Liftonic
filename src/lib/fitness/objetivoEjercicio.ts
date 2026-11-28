import { llamarGemini } from '@/lib/fit/scan';
export const limpiarObjetivo = (s: unknown) => typeof s === 'string' ? s.trim().slice(0,300) : '';
export async function objetivoAutomatico(d: { nombre: string; grupo_muscular_principal: string; [key: string]: unknown }): Promise<string> {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return '';
  try { const r = await llamarGemini(`Escribí una indicación breve de técnica (máximo 180 caracteres) para el ejercicio ${JSON.stringify(d.nombre)}, grupo ${JSON.stringify(d.grupo_muscular_principal)}. Solo texto, sin promesas médicas.`); return limpiarObjetivo(r.texto); }
  catch { return ''; }
}
