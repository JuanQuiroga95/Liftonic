import { NextRequest, NextResponse } from 'next/server'
import { google, generateText } from '@/lib/fitness/ai'
import { z } from 'zod'
import { getDb } from '@/lib/fitness/sql'
import { conModeloIA, mensajeErrorIA, sinRazonamiento } from '@/lib/fitness/ai'
import { sesionFit, clienteAutorizado, errorFit, ErrorFit, exigirFuncion, datosCliente, tieneFuncion } from '@/lib/fitness/http'
import { PROMPT_PLATO, TOPE_FOTOS_DIA, TOPE_TEXTOS_DIA, parsearDeteccion, alimentoDetectado, normalizar, diaUsoFoto } from '@/lib/fitness/fotoPlato'
import { macrosDe, paraCliente, esMenor } from '@/lib/fitness/nutricion'
import { fechaSchema, fotoSchema } from '@/lib/fitness/validacion'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Además del permiso que Master le da al profe, el profe elige a qué clientes les habilita la IA
// (fit_clientes.ia_fotos) para controlar el costo. Con la migración pendiente vale solo la del profe.
async function iaDelCliente(sql: ReturnType<typeof getDb>, clienteId: number): Promise<boolean> {
  const rows = await sql`SELECT ia_fotos FROM fit_clientes WHERE id=${clienteId}`
    .catch((e: any) => { if (['42703', '42P01'].includes(e?.code)) return [{ ia_fotos: true }]; throw e })
  return rows[0]?.ia_fotos !== false
}

/**
 * Cliente: ¿tiene la foto con IA? La usa la pantalla para mostrar o no el botón.
 * Profe (?cliente_id): si ese cliente la tiene habilitada y cuánto la usó en 30 días.
 */
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const sql = getDb()
    if (s.rol === 'profe_fit') {
      const c = await clienteAutorizado(s, req.nextUrl.searchParams.get('cliente_id'))
      const [p] = await sql`SELECT ia_fotos FROM fit_profes WHERE usuario_id=${c.profe_id}`
      const [uso] = await sql`SELECT COALESCE(SUM(fotos),0)::int AS fotos, COALESCE(SUM(textos),0)::int AS textos FROM fit_ia_uso
        WHERE cliente_id=${c.id} AND fecha >= CURRENT_DATE - 29`.catch(() => [])
      return NextResponse.json({ cliente: await iaDelCliente(sql, c.id), profe: !!p?.ia_fotos, configurada: !!process.env.GOOGLE_GENERATIVE_AI_API_KEY,
        uso30: { fotos: uso?.fotos || 0, textos: uso?.textos || 0 }, topes: { fotos: TOPE_FOTOS_DIA, textos: TOPE_TEXTOS_DIA } })
    }
    const c = await clienteAutorizado(s, null)
    await exigirFuncion(c.profe_id, 'ia_fotos')
    const hoy = diaUsoFoto()
    const [p] = await sql`SELECT ia_fotos FROM fit_profes WHERE usuario_id=${c.profe_id}`
    const [u] = await sql`SELECT fotos FROM fit_ia_uso WHERE cliente_id=${c.id} AND fecha=${hoy}::date`
    const motivo = !process.env.GOOGLE_GENERATIVE_AI_API_KEY ? 'El escaneo de platos todavía no está configurado.' : !p?.ia_fotos ? 'Tu profe debe solicitar la habilitación del escaneo de platos.'
      : !await iaDelCliente(sql, c.id) ? 'Pedile a tu profe que te habilite el escaneo de platos.' : null
    // El registro escribiendo o dictando usa la misma habilitación de IA, con su propio cupo.
    const [t] = await sql`SELECT textos FROM fit_ia_uso WHERE cliente_id=${c.id} AND fecha=${hoy}::date`.catch(() => [])
    const texto = { habilitada: !motivo && await tieneFuncion(c.profe_id, 'ia_texto'), restantes: Math.max(0, TOPE_TEXTOS_DIA - (t?.textos || 0)), tope: TOPE_TEXTOS_DIA }
    return NextResponse.json({ habilitada: !motivo, motivo, restantes: Math.max(0, TOPE_FOTOS_DIA - (u?.fotos || 0)), tope: TOPE_FOTOS_DIA, texto })
  } catch (e) { return errorFit(e) }
}

// Devuelve una PROPUESTA: no guarda nada. El cliente la corrige y la guarda como registro.
export async function POST(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    if (s.rol !== 'cliente_fit') throw new ErrorFit('Solo el cliente analiza sus fotos.', 403)
    const c = await clienteAutorizado(s, null)
    await exigirFuncion(c.profe_id, 'ia_fotos')
    const d = z.object({ imagen: fotoSchema.refine(Boolean, 'Falta la foto'), fecha: fechaSchema }).parse(await req.json())
    const sql = getDb()
    const hoy = diaUsoFoto()
    const [p] = await sql`SELECT ia_fotos FROM fit_profes WHERE usuario_id=${c.profe_id}`
    if (!p?.ia_fotos) throw new ErrorFit('La foto con IA todavía no está habilitada para tu profe.', 403)
    if (!await iaDelCliente(sql, c.id)) throw new ErrorFit('Tu profe todavía no te habilitó el escaneo de platos.', 403)
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY
    if (!apiKey) throw new ErrorFit('La IA no está configurada.', 503)
    // Se reserva el cupo antes de llamar a la IA y en una sola sentencia: dos fotos simultáneas no pasan el tope.
    const cupo = await sql`INSERT INTO fit_ia_uso(cliente_id,fecha,fotos) VALUES(${c.id},${hoy}::date,1)
      ON CONFLICT(cliente_id,fecha) DO UPDATE SET fotos=fit_ia_uso.fotos+1 WHERE fit_ia_uso.fotos<${TOPE_FOTOS_DIA} RETURNING fotos`
    if (!cupo.length) throw new ErrorFit(`Llegaste al tope de ${TOPE_FOTOS_DIA} fotos por hoy. Podés cargar la comida a mano o con el código de barras.`, 429)
    let resultado
    try {
      resultado = await conModeloIA(apiKey, 'vision', modelo => generateText({
        model: google(modelo), temperature: 0.2, maxOutputTokens: 2500, providerOptions: sinRazonamiento(modelo),
        messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT_PLATO }, { type: 'image', image: d.imagen }] }],
      }))
    } catch (e) {
      await sql`UPDATE fit_ia_uso SET fotos=GREATEST(fotos-1,0) WHERE cliente_id=${c.id} AND fecha=${hoy}::date`
      throw new ErrorFit(mensajeErrorIA(e), 502)
    }
    const uso = resultado.usage as any
    await sql`UPDATE fit_ia_uso SET tokens_in=tokens_in+${Number(uso?.inputTokens) || 0},tokens_out=tokens_out+${Number(uso?.outputTokens) || 0}
      WHERE cliente_id=${c.id} AND fecha=${hoy}::date`
    const detectados = parsearDeteccion(resultado.text)
    const palabras = Array.from(new Set(detectados.flatMap(x => normalizar(x.nombre).split(' ').filter(t => t.length > 2)))).map(t => `%${t.slice(0, 5)}%`)
    const candidatos = await sql`SELECT id,nombre,marca,fuente,kcal::float AS kcal,prot::float AS prot,carb::float AS carb,grasa::float AS grasa,porciones FROM fit_alimentos
      WHERE (profe_id IS NULL OR profe_id=${c.profe_id}) AND (fuente='base' OR lower(nombre) LIKE ANY(${palabras}::text[])) ORDER BY (fuente='base') DESC,id LIMIT 1000`
    const items = detectados.map(x => {
      const propuesta = alimentoDetectado(x, candidatos as any[])
      return { detectado: x.nombre, gramos: x.gramos, ...propuesta, ...(propuesta.alimento ? macrosDe(propuesta.alimento, x.gramos) : {}) }
    })
    const menor = esMenor((await datosCliente(c.id)).fecha_nac, hoy)
    return NextResponse.json(paraCliente({ items, restantes: TOPE_FOTOS_DIA - cupo[0].fotos, vacia: !detectados.length }, menor))
  } catch (e) { return errorFit(e) }
}

// El profe habilita o quita la IA (foto y texto) a un cliente suyo.
export async function PATCH(req: NextRequest) {
  try {
    const s = await sesionFit(req, true)
    const body = await req.json()
    const c = await clienteAutorizado(s, body.cliente_id)
    const d = z.object({ habilitada: z.boolean() }).parse(body)
    await getDb()`UPDATE fit_clientes SET ia_fotos=${d.habilitada} WHERE id=${c.id}`
    return NextResponse.json({ ok: true, cliente: d.habilitada })
  } catch (e) { return errorFit(e) }
}
