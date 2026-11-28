import { NextRequest, NextResponse } from 'next/server'
import { google, generateText } from '@/lib/fitness/ai'
import { z } from 'zod'
import { getDb } from '@/lib/fitness/sql'
import { conModeloIA, mensajeErrorIA, sinRazonamiento } from '@/lib/fitness/ai'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit, exigirFuncion, datosCliente } from '@/lib/fitness/http'
import { faltaMigracionFit } from '@/lib/fitness/db'
import { promptTexto, parsearDeteccion, diaUsoFoto, TOPE_TEXTOS_DIA, MAX_TEXTO_COMIDA } from '@/lib/fitness/fotoPlato'
import { proponerItems } from '@/lib/fitness/iaNutriDb'
import { paraCliente, esMenor } from '@/lib/fitness/nutricion'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

// "Dos huevos revueltos y una tostada con palta" → propuesta de alimentos y gramos. Como la foto,
// devuelve una PROPUESTA: no guarda nada hasta que el cliente la revisa y la confirma.
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    if (s.rol !== 'cliente_fit') throw new ErrorFit('Solo el cliente registra sus comidas.', 403)
    const c = await clienteAutorizado(s, null)
    await exigirFuncion(c.profe_id, 'ia_texto')
    const d = z.object({ texto: z.string().trim().min(3, 'Contá qué comiste.').max(MAX_TEXTO_COMIDA, 'Es muy largo: registrá una comida por vez.') }).parse(await req.json())
    const sql = getDb()
    // Misma habilitación de IA que la foto: Master la controla por profe mirando el costo.
    const [p] = await sql`SELECT ia_fotos FROM fit_profes WHERE usuario_id=${c.profe_id}`
    if (!p?.ia_fotos) throw new ErrorFit('La IA todavía no está habilitada para tu profe.', 403)
    // Y el profe elige a qué clientes se la da (sin la columna todavía, vale la del profe).
    const [cli] = await sql`SELECT ia_fotos FROM fit_clientes WHERE id=${c.id}`.catch(e => { if (faltaMigracionFit(e)) return [{ ia_fotos: true }]; throw e })
    if (cli?.ia_fotos === false) throw new ErrorFit('Tu profe todavía no te habilitó el registro con IA.', 403)
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY
    if (!apiKey) throw new ErrorFit('La IA no está configurada.', 503)
    const hoy = diaUsoFoto()
    // Cupo reservado en una sola sentencia antes de llamar a la IA, igual que con las fotos.
    const cupo = await sql`INSERT INTO fit_ia_uso(cliente_id,fecha,textos) VALUES(${c.id},${hoy}::date,1)
      ON CONFLICT(cliente_id,fecha) DO UPDATE SET textos=fit_ia_uso.textos+1 WHERE fit_ia_uso.textos<${TOPE_TEXTOS_DIA} RETURNING textos`
      .catch(e => { if (faltaMigracionFit(e)) throw new ErrorFit('El registro escribiendo se activa cuando se ejecuten las migraciones de Fitness.', 503); throw e })
    if (!cupo.length) throw new ErrorFit(`Llegaste al tope de ${TOPE_TEXTOS_DIA} registros con IA por hoy. Podés buscar el alimento o cargarlo a mano.`, 429)
    let resultado
    try {
      resultado = await conModeloIA(apiKey, 'texto', modelo => generateText({ model: google(modelo), temperature: 0.1, maxOutputTokens: 1500, providerOptions: sinRazonamiento(modelo), prompt: promptTexto(d.texto) }))
    } catch (e) {
      await sql`UPDATE fit_ia_uso SET textos=GREATEST(textos-1,0) WHERE cliente_id=${c.id} AND fecha=${hoy}::date`
      throw new ErrorFit(mensajeErrorIA(e), 502)
    }
    const uso = resultado.usage as any
    await sql`UPDATE fit_ia_uso SET tokens_in=tokens_in+${Number(uso?.inputTokens) || 0},tokens_out=tokens_out+${Number(uso?.outputTokens) || 0}
      WHERE cliente_id=${c.id} AND fecha=${hoy}::date`
    const detectados = parsearDeteccion(resultado.text)
    const items = detectados.length ? await proponerItems(c.profe_id, detectados) : []
    const menor = esMenor((await datosCliente(c.id)).fecha_nac, hoy)
    return NextResponse.json(paraCliente({ items, restantes: TOPE_TEXTOS_DIA - cupo[0].textos, vacia: !detectados.length }, menor))
  } catch (e) { return errorFit(e) }
}
