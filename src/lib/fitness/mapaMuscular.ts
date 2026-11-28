// El mapa muscular: cuánto trabaja cada músculo una rutina, pintado sobre el cuerpo.
//
// Se dibuja sobre el mismo render anatómico del wellness (/images/anatomy-render.png,
// 1024×1024: frente a la izquierda, espalda a la derecha). Cada músculo es una forma
// calcada sobre la imagen; el color se mezcla con la textura (mix-blend-mode: color),
// así se sigue viendo el render y no un dibujo plano encima.
import type { PlanSesion } from './sesiones.ts'
import { MUSCULOS } from './validacion.ts'

export type Musculo = Exclude<typeof MUSCULOS[number], 'Cuerpo completo'>
export type Vista = 'frente' | 'espalda'
// El mapa es más fino que la biblioteca: la espalda se ve en tres zonas, alta, media y
// baja (por zona y no por músculo: en cada una trabajan varios) y la canilla de adelante es el tibial, no el gemelo. Los ejercicios siguen
// guardando el grupo de la biblioteca; la zona sale del grupo y del nombre.
export type Zona = Exclude<Musculo, 'Espalda'> | 'Espalda alta' | 'Espalda media' | 'Espalda baja' | 'Tibiales'
// `nombre` es cómo se llama la forma en esa vista cuando no coincide con la zona: el
// antebrazo de adelante es la zona de los braquiales.
export type Region = { vista: Vista; musculo: Zona; d: string; nombre?: string }
const NOMBRE: Partial<Record<`${Vista}:${Zona}`, string>> = { 'frente:Antebrazos': 'Braquiales' }

const TRAPECIO = /encogim|shrug|trapec|remo al ment[oó]n|upright row/i
const LUMBAR = /lumbar|hiperext|extensi[oó]n de (espalda|tronco|cadera en banco)|back ext|good ?morning|buenos d[ií]as|superman|peso muerto(?! rumano)|deadlift(?! romanian)|rack pull/i
const TIBIAL = /tibial|dorsiflex|shin/i
/** En qué zona del mapa cae un grupo de la biblioteca, según el ejercicio. */
export function zonaDe(grupo: string, nombre = ''): Zona | null {
  if (grupo === 'Cuerpo completo' || !(MUSCULOS as readonly string[]).includes(grupo)) return null
  if (grupo === 'Espalda') return TRAPECIO.test(nombre) ? 'Espalda alta' : LUMBAR.test(nombre) ? 'Espalda baja' : 'Espalda media'
  if (grupo === 'Gemelos') return TIBIAL.test(nombre) ? 'Tibiales' : 'Gemelos'
  return grupo as Zona
}
/** El grupo de la biblioteca que contiene una zona del mapa. */
export function grupoDeZona(z: string): string {
  return z === 'Espalda alta' || z === 'Espalda media' || z === 'Espalda baja' ? 'Espalda' : z === 'Tibiales' ? 'Gemelos' : z
}

// ─── Las formas ───────────────────────────────────────────────────────────────
// Se traza el lado izquierdo de la imagen y se espeja sobre el eje del cuerpo. El
// render no es simétrico al píxel: la columna está en x≈768 y las piernas de atrás
// se abren un poco más, así que algunas formas llevan su propio eje.
type Pt = [number, number]
const EJE: Record<Vista, number> = { frente: 263, espalda: 766 }
const EJE_PROPIO: Partial<Record<`${Vista}:${Zona}`, number>> = { 'frente:Bíceps': 262, 'frente:Antebrazos': 261, 'espalda:Gemelos': 771, 'frente:Tibiales': 262, 'espalda:Espalda media': 768 }
const LADO: Record<Vista, Partial<Record<Zona, Pt[]>>> = {
  frente: {
    Pecho: [[262,200],[225,196],[195,205],[178,225],[176,255],[188,285],[215,302],[245,305],[262,298]],
    Deltoides: [[195,195],[170,192],[148,205],[135,230],[132,262],[145,275],[165,262],[178,235],[190,212]],
    Bíceps: [[150,258],[132,268],[120,290],[113,318],[115,340],[128,350],[148,348],[160,325],[166,295],[163,270]],
    Antebrazos: [[118,354],[103,366],[95,395],[88,430],[85,458],[96,467],[112,461],[125,435],[138,405],[147,376],[146,358],[132,352]],
    Cuádriceps: [[200,470],[178,500],[165,560],[170,630],[185,690],[205,700],[222,680],[240,620],[248,560],[250,510],[235,485]],
    Aductores: [[250,505],[260,515],[260,560],[255,610],[244,622],[241,570],[245,525]],
    Tibiales: [[178,728],[168,770],[170,830],[180,872],[192,868],[196,820],[197,765],[192,735]],
  },
  espalda: {
    'Espalda media': [[708,214],[732,228],[748,266],[756,312],[746,338],[726,356],[712,382],[700,404],[688,384],[681,340],[679,292],[685,250],[696,224]],
    Deltoides: [[690,195],[665,192],[645,205],[635,235],[640,262],[660,265],[688,240],[700,215]],
    Tríceps: [[640,262],[628,285],[622,320],[628,360],[645,370],[662,345],[668,300],[665,268]],
    Antebrazos: [[628,365],[615,390],[600,440],[595,475],[608,478],[625,440],[640,400],[648,372]],
    Glúteos: [[764,434],[734,426],[708,438],[695,470],[698,515],[718,545],[748,545],[764,530]],
    Isquiotibiales: [[699,550],[688,590],[690,660],[702,700],[722,705],[744,690],[754,640],[756,585],[744,553]],
    Gemelos: [[688,702],[674,738],[674,790],[684,830],[702,840],[722,832],[738,800],[742,752],[730,712],[708,698]],
  },
}
// Las formas del medio se trazan por la mitad izquierda, de arriba abajo, y se cierran espejadas.
const CENTRO: Record<Vista, Partial<Record<Zona, Pt[]>>> = {
  frente: { Abdominales: [[263,305],[225,305],[208,340],[208,420],[224,462],[263,482]] },
  espalda: {
    'Espalda alta': [[768,124],[746,142],[722,168],[694,190],[690,202],[708,212],[734,226],[750,268],[760,316],[768,342]],
    'Espalda baja': [[768,346],[752,340],[736,356],[722,384],[716,412],[724,430],[748,428],[768,436]],
  },
}
const EJE_CENTRO: Partial<Record<Zona, number>> = { 'Espalda alta': 768, 'Espalda baja': 768 }

/** Polígono cerrado → curva suave (Catmull-Rom a Bézier): bordes redondeados, como un músculo. */
function suave(p: Pt[]): string {
  const n = p.length, f = (v: number) => Math.round(v * 10) / 10
  let d = `M${f(p[0][0])},${f(p[0][1])}`
  for (let i = 0; i < n; i++) {
    const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n], e = p[(i + 2) % n]
    d += `C${f(b[0] + (c[0] - a[0]) / 6)},${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)},${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])},${f(c[1])}`
  }
  return d + 'Z'
}

const espejo = (p: Pt[], eje: number) => p.map(([x, y]) => [2 * eje - x, y] as Pt).reverse()
export const REGIONES: Region[] = (['frente', 'espalda'] as const).flatMap(vista => [
  ...Object.entries(LADO[vista]).flatMap(([m, p]) => {
    const eje = EJE_PROPIO[`${vista}:${m as Zona}`] ?? EJE[vista]
    const nombre = NOMBRE[`${vista}:${m as Zona}`]
    return [{ vista, musculo: m as Zona, d: suave(p!), nombre }, { vista, musculo: m as Zona, d: suave(espejo(p!, eje)), nombre }]
  }),
  ...Object.entries(CENTRO[vista]).map(([m, p]) => ({ vista, musculo: m as Zona, d: suave([...p!, ...espejo(p!, EJE_CENTRO[m as Zona] ?? EJE[vista]).slice(1, -1)]) })),
])
/** Las zonas en el orden de la lista: la espalda donde iba en la biblioteca, el tibial al lado del gemelo. */
export const ZONAS: Zona[] = MUSCULOS.flatMap((m): Zona[] => m === 'Cuerpo completo' ? [] : m === 'Espalda' ? ['Espalda alta', 'Espalda media', 'Espalda baja'] : m === 'Gemelos' ? ['Gemelos', 'Tibiales'] : [m])

// ─── El volumen ───────────────────────────────────────────────────────────────
// Mismo criterio que la pantalla de Carga: cada serie de trabajo suma 1 al grupo
// principal del ejercicio; las aproximaciones no cuentan. Lo secundario se informa
// aparte y no pinta: si no, un press de banca pintaría tríceps y hombro como si se
// los hubiera entrenado directo.
export type GruposEjercicio = { principal: string | null; secundarios: string[] }
export type VolumenMusculo = { series: number; secundarias: number; ejercicios: string[] }

export function volumenPorMusculo(plan: Pick<PlanSesion, 'bloques'>, grupos: Map<number, GruposEjercicio>) {
  const out = new Map<string, VolumenMusculo>()
  const de = (m: string) => out.get(m) ?? (out.set(m, { series: 0, secundarias: 0, ejercicios: [] }), out.get(m)!)
  for (const b of plan.bloques) {
    // En un circuito por vueltas cada ejercicio se repite una vez por vuelta.
    const vueltas = b.tipo === 'circuito' && !b.trabajo_seg ? Math.max(1, b.ciclos || 1) : 1
    for (const e of b.ejercicios) {
      const g = grupos.get(Number(e.ejercicio_id))
      if (!g?.principal) continue
      const n = e.series.filter(s => s.tipo !== 'aproximacion').length * vueltas
      if (!n) continue
      const nombre = e.nombre || ''
      const zona = zonaDe(g.principal, nombre)
      if (zona) {
        const p = de(zona); p.series += n
        if (!p.ejercicios.includes(nombre)) p.ejercicios.push(nombre)
      }
      for (const s of g.secundarios) { const z = s !== g.principal && zonaDe(s, nombre); if (z && z !== zona) de(z).secundarias += n }
    }
  }
  return out
}

// ─── El estado ────────────────────────────────────────────────────────────────
// Series de trabajo por músculo. En una sesión, más de 10 directas para un mismo
// músculo ya rinden poco y suman fatiga; menos de 4 es apenas un estímulo. En la
// semana, la referencia habitual de hipertrofia es 10 a 20.
export const UMBRALES = { sesion: { minimo: 4, maximo: 10 }, semana: { minimo: 10, maximo: 20 } } as const
export type Estado = 'insuficiente' | 'optimo' | 'excesivo'
export const ESTADOS: Record<Estado, { etiqueta: string; color: string }> = {
  optimo: { etiqueta: 'Volumen óptimo', color: '#22c55e' },
  insuficiente: { etiqueta: 'Insuficiente', color: '#f5a524' },
  excesivo: { etiqueta: 'Excesivo', color: '#ef4444' },
}
export function estadoMusculo(series: number, escala: keyof typeof UMBRALES = 'sesion'): Estado | null {
  if (!(series > 0)) return null
  const u = UMBRALES[escala]
  return series < u.minimo ? 'insuficiente' : series > u.maximo ? 'excesivo' : 'optimo'
}
