// ─── Capas dibujadas sobre el video (o sobre la grilla, sin video) ──────────
// Se dibuja en coordenadas de la imagen original; los grosores se expresan en
// píxeles de pantalla y se dividen por la escala para que se vean iguales en
// cualquier tamaño. Los colores salen de las variables --t-canvas-* del tema de
// cada app (Wellness y Liftonic tienen su propia estética).

import type { Analisis } from '@/lib/fit/tecnica/analisis'
import { cuadroFantasma, repEnCuadro } from '@/lib/fit/tecnica/analisis'
import type { Articulacion, Cuadro, Punto } from '@/lib/fit/tecnica/tipos'
import { angulo } from '@/lib/fit/tecnica/geometria'

export interface Capas { esqueleto: boolean; fantasma: boolean; trayectoria: boolean; plomada: boolean; angulos: boolean }

export interface Paleta { ok: string; critico: string; barra: string; fantasma: string; plomada: string; fondo: string; grilla: string; texto: string }
const POR_DEFECTO: Paleta = { ok: '#D9F99D', critico: '#A855F7', barra: '#22D3EE', fantasma: '#E0F2FE', plomada: 'rgba(255,255,255,0.45)', fondo: '#0B0D12', grilla: 'rgba(255,255,255,0.06)', texto: '#FFFFFF' }

/** Lee la paleta del tema desde las variables CSS del elemento (o sus padres). */
export function paletaDe(el: Element): Paleta {
  const css = getComputedStyle(el)
  const v = (nombre: string, def: string) => css.getPropertyValue(nombre).trim() || def
  return {
    ok: v('--t-canvas-ok', POR_DEFECTO.ok), critico: v('--t-canvas-critico', POR_DEFECTO.critico),
    barra: v('--t-canvas-barra', POR_DEFECTO.barra), fantasma: v('--t-canvas-fantasma', POR_DEFECTO.fantasma),
    plomada: v('--t-canvas-plomada', POR_DEFECTO.plomada), fondo: v('--t-canvas-fondo', POR_DEFECTO.fondo),
    grilla: v('--t-canvas-grilla', POR_DEFECTO.grilla), texto: v('--t-canvas-texto', POR_DEFECTO.texto),
  }
}

const SEGMENTOS: [Articulacion, Articulacion][] = [
  ['oreja', 'hombro'], ['hombro', 'codo'], ['codo', 'muneca'], ['hombro', 'cadera'],
  ['cadera', 'rodilla'], ['rodilla', 'tobillo'], ['tobillo', 'talon'], ['talon', 'pie'], ['pie', 'tobillo'],
]
const PUNTOS: Articulacion[] = ['hombro', 'codo', 'muneca', 'cadera', 'rodilla', 'tobillo']
const ARCOS: [Articulacion, Articulacion, Articulacion][] = [
  ['hombro', 'codo', 'muneca'], ['codo', 'hombro', 'cadera'], ['hombro', 'cadera', 'rodilla'], ['cadera', 'rodilla', 'tobillo'],
]

/** Articulaciones con una métrica en vivo fuera de rango en este cuadro. */
export function articulacionesFuera(a: Analisis, f: number): Set<Articulacion> {
  const fuera = new Set<Articulacion>()
  const c = a.serie.cuadros[f]
  if (!c) return fuera
  for (const fila of a.def.live) {
    if (!fila.rango) continue
    const v = fila.valor(a.metricas[f], c, a.ppm)
    if (v < fila.rango[0] || v > fila.rango[1]) fuera.add(fila.articulacion)
  }
  return fuera
}

export function dibujar(ctx: CanvasRenderingContext2D, a: Analisis, f: number, capas: Capas, escala: number, sinVideo: boolean, COLOR: Paleta = POR_DEFECTO) {
  const { ancho, alto, cuadros } = a.serie
  const px = (n: number) => n / escala
  ctx.clearRect(0, 0, ancho, alto)
  if (sinVideo) grilla(ctx, a, px, COLOR)
  const c = cuadros[f]
  if (!c) return

  if (capas.plomada) {
    ctx.save()
    ctx.strokeStyle = COLOR.plomada
    ctx.lineWidth = px(1.5)
    ctx.setLineDash([px(6), px(6)])
    ctx.beginPath(); ctx.moveTo(a.plomadaX, 0); ctx.lineTo(a.plomadaX, alto); ctx.stroke()
    ctx.restore()
  }

  if (capas.fantasma) {
    const k = cuadroFantasma(a, f)
    if (k != null && cuadros[k]) {
      const g = cuadros[k], ancla = a.def.anclaFantasma
      const dx = c[ancla].x - g[ancla].x, dy = c[ancla].y - g[ancla].y
      const mov = (p: Punto) => ({ x: p.x + dx, y: p.y + dy })
      ctx.save()
      ctx.globalAlpha = 0.38
      ctx.shadowColor = COLOR.fantasma
      ctx.shadowBlur = px(8)
      esqueleto(ctx, g, () => COLOR.fantasma, px(7), mov)
      ctx.restore()
    }
  }

  const rep = repEnCuadro(a.reps, f)
  if (capas.trayectoria && rep) {
    const b = a.def.barra
    ctx.save()
    ctx.strokeStyle = COLOR.barra
    ctx.globalAlpha = 0.75
    ctx.lineWidth = px(2.5)
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (let i = rep.inicio; i <= Math.min(f, rep.fin); i++) {
      const p = cuadros[i][b]
      if (i === rep.inicio) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y)
    }
    ctx.stroke()
    ctx.globalAlpha = 1
    ctx.shadowColor = COLOR.barra
    ctx.shadowBlur = px(12)
    ctx.lineWidth = px(3)
    ctx.beginPath(); ctx.arc(c[b].x, c[b].y, px(9), 0, Math.PI * 2); ctx.stroke()
    ctx.restore()
  }

  if (capas.esqueleto) {
    const fuera = articulacionesFuera(a, f)
    const critico = a.critico[f]
    const color = (x: Articulacion, y: Articulacion) => critico || fuera.has(x) || fuera.has(y) ? COLOR.critico : COLOR.ok
    ctx.save()
    esqueleto(ctx, c, color, px(5))
    for (const j of PUNTOS) {
      ctx.fillStyle = COLOR.fondo
      ctx.beginPath(); ctx.arc(c[j].x, c[j].y, px(4.5), 0, Math.PI * 2); ctx.fill()
      ctx.strokeStyle = color(j, j); ctx.lineWidth = px(2); ctx.stroke()
    }
    // Círculos numerados, iguales a los de la tabla "en vivo".
    ctx.font = `700 ${px(11)}px 'DM Sans', system-ui, sans-serif`
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    for (const fila of a.def.live) {
      if (fila.n == null) continue
      const p = c[fila.articulacion]
      const bx = p.x + px(16) * a.adelante, by = p.y - px(16)
      ctx.fillStyle = fuera.has(fila.articulacion) ? COLOR.critico : COLOR.ok
      ctx.beginPath(); ctx.arc(bx, by, px(9), 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = COLOR.fondo
      ctx.fillText(String(fila.n), bx, by + px(0.5))
    }
    ctx.restore()
  }

  if (capas.angulos) {
    ctx.save()
    ctx.font = `600 ${px(11)}px 'DM Sans', system-ui, sans-serif`
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    for (const [p1, v, p2] of ARCOS) arco(ctx, c[p1], c[v], c[p2], px, COLOR)
    ctx.restore()
  }
}

function esqueleto(ctx: CanvasRenderingContext2D, c: Cuadro, color: (a: Articulacion, b: Articulacion) => string, grosor: number, mov = (p: Punto) => p) {
  ctx.lineCap = 'round'
  ctx.lineWidth = grosor
  for (const [x, y] of SEGMENTOS) {
    const p = mov(c[x]), q = mov(c[y])
    ctx.strokeStyle = color(x, y)
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke()
  }
}

function arco(ctx: CanvasRenderingContext2D, a: Punto, b: Punto, c: Punto, px: (n: number) => number, COLOR: Paleta) {
  const a1 = Math.atan2(a.y - b.y, a.x - b.x), a2 = Math.atan2(c.y - b.y, c.x - b.x)
  let d = a2 - a1
  while (d > Math.PI) d -= 2 * Math.PI
  while (d < -Math.PI) d += 2 * Math.PI
  ctx.strokeStyle = COLOR.texto
  ctx.lineWidth = px(1.5)
  ctx.beginPath(); ctx.arc(b.x, b.y, px(24), a1, a1 + d, d < 0); ctx.stroke()
  const medio = a1 + d / 2
  const tx = b.x + Math.cos(medio) * px(40), ty = b.y + Math.sin(medio) * px(40)
  const texto = `${Math.round(angulo(a, b, c))}°`
  ctx.fillStyle = COLOR.fondo
  const w = ctx.measureText(texto).width + px(8)
  ctx.fillRect(tx - w / 2, ty - px(8), w, px(16))
  ctx.fillStyle = COLOR.texto
  ctx.fillText(texto, tx, ty)
}

function grilla(ctx: CanvasRenderingContext2D, a: Analisis, px: (n: number) => number, COLOR: Paleta) {
  const { ancho, alto } = a.serie
  ctx.fillStyle = COLOR.fondo
  ctx.fillRect(0, 0, ancho, alto)
  // Una línea cada 25 cm reales: sirve de escala en el modo sin video.
  const paso = a.ppm * 0.25
  if (!(paso > 4)) return
  ctx.strokeStyle = COLOR.grilla
  ctx.lineWidth = px(1)
  ctx.beginPath()
  for (let x = ((a.plomadaX % paso) + paso) % paso; x < ancho; x += paso) { ctx.moveTo(x, 0); ctx.lineTo(x, alto) }
  for (let y = alto; y > 0; y -= paso) { ctx.moveTo(0, y); ctx.lineTo(ancho, y) }
  ctx.stroke()
}
