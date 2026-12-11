import { llamarGemini } from '@/lib/fit/scan';
// Use Liftonic's configured provider and its existing timeout/error handling.
export const google = (model: string) => model;
export const sinRazonamiento = (_model: string) => ({});
export const mensajeErrorIA = (e: unknown) => e instanceof Error ? e.message : 'No se pudo completar la consulta a la IA.';
export async function conModeloIA<T>(_key: string, _type: string, run: (model: string) => Promise<T>) { return run(process.env.GEMINI_MODEL || 'configured'); }
export async function generateText(options: { model: string; prompt?: string; messages?: { role: string; content: { type: string; text?: string; image?: string }[] }[]; temperature?: number; maxOutputTokens?: number; providerOptions?: unknown }) {
  const parts = options.messages?.flatMap(m => m.content) ?? [];
  const result = await llamarGemini(options.prompt || parts.find(p => p.type === 'text')?.text || '', parts.find(p => p.type === 'image')?.image);
  return { text: result.texto, usage: { inputTokens: result.tokensIn, outputTokens: result.tokensOut } };
}
