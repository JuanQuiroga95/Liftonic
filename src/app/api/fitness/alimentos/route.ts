import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/fitness/sql'
import { sesionFit, errorFit, ErrorFit } from '@/lib/fitness/http'
import { alimentoDesdeOff, codigoValido } from '@/lib/fitness/nutricion'

export const dynamic = 'force-dynamic'
const COLUMNAS = 'id,nombre,marca,codigo_barras,kcal::float AS kcal,prot::float AS prot,carb::float AS carb,grasa::float AS grasa,porciones,fuente'

// Búsqueda por texto: solo contra la base propia (genéricos + productos ya escaneados). La búsqueda
// de Open Food Facts es difusa y tiene un tope de ~10 pedidos por minuto: no sirve para autocompletar.
// Código de barras: primero la base propia; si no está, Open Food Facts y se guarda para la próxima.
export async function GET(req: NextRequest) {
  try {
    await sesionFit(req)
    const sql = getDb()
    const q = req.nextUrl.searchParams
    const barras = q.get('barras')
    if (barras !== null) {
      if (!codigoValido(barras)) throw new ErrorFit('El código no es válido. Probá escanearlo de nuevo o cargalo a mano.')
      const local = await sql(`SELECT ${COLUMNAS} FROM fit_alimentos WHERE codigo_barras=$1`, [barras])
      if (local.length) return NextResponse.json({ alimento: local[0] })
      const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${barras}.json?fields=product_name,product_name_es,brands,nutriments,serving_quantity,serving_size`,
        { headers: { 'User-Agent': 'Liftonic/1.0 (https://liftonic-blush.vercel.app)' }, cache: 'no-store', signal: AbortSignal.timeout(8000) }).catch(() => null)
      if (!r) throw new ErrorFit('No se pudo consultar la base de productos. Cargalo a mano.', 502)
      const a = r.ok ? alimentoDesdeOff(barras, await r.json().catch(() => null)) : null
      if (!a) return NextResponse.json({ alimento: null })
      const rows = await sql(`INSERT INTO fit_alimentos(fuente,codigo_barras,nombre,marca,kcal,prot,carb,grasa,porciones) VALUES('off',$1,$2,$3,$4,$5,$6,$7,$8::jsonb)
        ON CONFLICT (codigo_barras) WHERE codigo_barras IS NOT NULL DO UPDATE SET nombre=EXCLUDED.nombre RETURNING ${COLUMNAS}`,
        [a.codigo_barras, a.nombre, a.marca, a.kcal, a.prot, a.carb, a.grasa, JSON.stringify(a.porciones)])
      return NextResponse.json({ alimento: rows[0] })
    }
    // Sin tildes de los dos lados: "jamon" encuentra "Jamón".
    const texto = (q.get('q') || '').trim().slice(0, 80).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    if (texto.length < 2) return NextResponse.json({ alimentos: [] })
    const patron = `%${texto.replace(/[\\%_]/g, m => '\\' + m)}%`
    const sinTildes = (col: string) => `translate(lower(${col}),'áéíóúüñ','aeiouun')`
    const alimentos = await sql(`SELECT ${COLUMNAS} FROM fit_alimentos WHERE ${sinTildes('nombre')} LIKE $1 OR ${sinTildes("coalesce(marca,'')")} LIKE $1
      ORDER BY (fuente='base') DESC, position($2 in ${sinTildes('nombre')}), length(nombre) LIMIT 20`, [patron, texto])
    return NextResponse.json({ alimentos })
  } catch (e) { return errorFit(e) }
}
