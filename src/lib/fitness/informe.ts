import { comparar, type Evaluacion, type Diferencia } from './evaluaciones.ts'

// El informe de evolución del cliente: un HTML para imprimir o guardar en PDF,
// con antes/después de fotos y medidas, RM, adherencia y readiness. Puro, sin
// DOM: los gráficos son SVG en línea para que salgan igual en cualquier impresora.

export type DatosInforme = {
  cliente: { nombre: string; objetivo?: string; foto_url?: string }
  profe?: string
  desde: string
  hasta: string
  evaluaciones: (Evaluacion & { fecha: string })[]
  tests: { ejercicio: string; rm_estimado: number | null; realizado_el: string | null }[]
  progreso: { adherencia: number | null; diasTotal: number; records: { tipo: string; ejercicio: string; fecha: string; valor: number }[] } | null
  checkins: { fecha: string; puntaje: number }[]
  dolores: { fecha: string; zona: string; lado: string | null; intensidad: number }[]
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const fecha = (f: string) => f.split('-').reverse().join('/')
const num = (n: number, d = 1) => n.toLocaleString('es-AR', { maximumFractionDigits: d })
const fotoOk = (f?: string) => !!f && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(f)

/** Las dos evaluaciones a comparar: la primera del período (o, si no hay, la última de antes) y la más reciente. */
export function parEvaluaciones<T extends { fecha: string }>(evals: T[], desde: string, hasta: string): { antes: T | null; despues: T | null } {
  const orden = [...evals].filter(e => e.fecha <= hasta).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const despues = orden.at(-1) ?? null
  const primera = orden.find(e => e.fecha >= desde) ?? null
  const previa = [...orden].reverse().find(e => e.fecha < desde) ?? null
  const antes = primera && primera !== despues ? primera : previa
  return { antes: antes && antes !== despues ? antes : null, despues }
}

/** RM por ejercicio: el de referencia (el último antes del período o el primero dentro) y el mejor del período. */
export function evolucionRm(tests: DatosInforme['tests'], desde: string, hasta: string) {
  const por = new Map<string, { fecha: string; rm: number }[]>()
  for (const t of tests) if (t.realizado_el && t.rm_estimado && t.realizado_el <= hasta) por.set(t.ejercicio, [...(por.get(t.ejercicio) || []), { fecha: t.realizado_el, rm: t.rm_estimado }])
  const out: { ejercicio: string; inicio: number; mejor: number; pct: number }[] = []
  for (const [ejercicio, l] of Array.from(por)) {
    l.sort((a, b) => a.fecha.localeCompare(b.fecha))
    const enPeriodo = l.filter(x => x.fecha >= desde)
    if (!enPeriodo.length) continue
    const inicio = [...l].reverse().find(x => x.fecha < desde) ?? enPeriodo[0]
    const mejor = Math.max(...enPeriodo.map(x => x.rm))
    out.push({ ejercicio, inicio: inicio.rm, mejor, pct: Math.round((mejor - inicio.rm) / inicio.rm * 100) })
  }
  return out.sort((a, b) => b.pct - a.pct || b.mejor - a.mejor)
}

/** Línea en SVG: un punto por fecha (eje x proporcional al tiempo), con el primer y el último valor rotulados. */
export function lineaSvg(serie: { fecha: string; v: number }[], { ancho = 520, alto = 140, color = '#f97316', unidad = '', min, max }: { ancho?: number; alto?: number; color?: string; unidad?: string; min?: number; max?: number } = {}) {
  if (serie.length < 2) return ''
  const xs = serie.map(p => Date.parse(p.fecha + 'T12:00:00'))
  const x0 = Math.min(...xs), x1 = Math.max(...xs)
  const vs = serie.map(p => p.v), rango = Math.max(...vs) - Math.min(...vs) || 1
  const lo = min ?? Math.min(...vs) - rango * 0.25, hi = max ?? Math.max(...vs) + rango * 0.25
  const px = (t: number) => 28 + (x1 === x0 ? 0.5 : (t - x0) / (x1 - x0)) * (ancho - 56)
  const py = (v: number) => 18 + (1 - (v - lo) / (hi - lo || 1)) * (alto - 42)
  const pts = serie.map((p, i) => [px(xs[i]), py(p.v)] as const)
  const base = alto - 22, id = `g${color.slice(1)}`
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
  const area = `${d}L${pts.at(-1)![0].toFixed(1)},${base}L${pts[0][0].toFixed(1)},${base}Z`
  const rot = (i: number, ancla: string) => `<text x="${pts[i][0].toFixed(1)}" y="${(pts[i][1] - 9).toFixed(1)}" text-anchor="${ancla}" class="v">${num(serie[i].v)}${esc(unidad)}</text>`
  return `<svg viewBox="0 0 ${ancho} ${alto}" class="grafico" role="img" aria-label="De ${num(serie[0].v)} a ${num(serie.at(-1)!.v)}${esc(unidad)}">`
    + `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`
    + `<line x1="28" x2="${ancho - 28}" y1="${base}" y2="${base}" stroke="#e5e5e5"/>`
    + `<path d="${area}" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
    + (pts.length > 14 ? '' : pts.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#fff" stroke="${color}" stroke-width="2"/>`).join(''))
    + rot(0, 'start') + rot(pts.length - 1, 'end')
    + `<text x="28" y="${alto - 6}" class="f">${fecha(serie[0].fecha)}</text><text x="${ancho - 28}" y="${alto - 6}" text-anchor="end" class="f">${fecha(serie.at(-1)!.fecha)}</text></svg>`
}

function filaDiferencia(d: Diferencia) {
  const clase = d.diff === null || d.diff === 0 || d.sentido === 0 ? 'neutro' : Math.sign(d.diff) === d.sentido ? 'bien' : 'mal'
  const flecha = d.diff === null || d.diff === 0 ? '' : d.diff > 0 ? '▲ ' : '▼ '
  const v = (x: number | null) => x === null ? '—' : `${num(x)} ${esc(d.unidad)}`
  return `<tr><td>${esc(d.etiqueta)}</td><td>${v(d.antes)}</td><td>${v(d.despues)}</td><td class="${clase}">${d.diff === null ? '—' : `${flecha}${d.diff > 0 ? '+' : ''}${num(d.diff)} ${esc(d.unidad)}`}</td></tr>`
}

function anillo(pct: number | null, etiqueta: string, color = '#f97316') {
  const p = pct === null ? 0 : Math.max(0, Math.min(100, pct)), r = 30, c = 2 * Math.PI * r
  return `<div class="kpi"><svg viewBox="0 0 76 76" width="76" height="76" aria-hidden="true"><circle cx="38" cy="38" r="${r}" fill="none" stroke="#eee" stroke-width="7"/>`
    + `<circle cx="38" cy="38" r="${r}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(c * p / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 38 38)"/>`
    + `<text x="38" y="44" text-anchor="middle" class="n">${pct === null ? '—' : Math.round(pct)}</text></svg><span>${esc(etiqueta)}</span></div>`
}

const CSS = `@page{size:A4;margin:14mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media screen{body{max-width:820px;margin:0 auto!important;padding:20px 16px}}
body{font-family:Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#151515;margin:0;font-size:12px;line-height:1.45}
.portada{display:flex;gap:18px;align-items:center;padding:22px 24px;border-radius:18px;color:#fff;background:linear-gradient(120deg,#0f0f0f 0%,#1f1f1f 55%,#f97316 160%)}
.portada img{width:74px;height:74px;border-radius:50%;object-fit:cover;border:3px solid rgba(255,255,255,.85)}
.portada h1{margin:0;font-size:26px;letter-spacing:-.02em}.portada p{margin:2px 0 0;opacity:.85}.eyebrow{text-transform:uppercase;letter-spacing:.14em;font-size:10px;opacity:.75;margin:0}
.destacado{margin-left:auto;text-align:right}.destacado b{display:block;font-size:30px;color:#fdba74;letter-spacing:-.02em}
h2{font-size:14px;margin:22px 0 10px;padding-bottom:5px;border-bottom:2px solid #f97316;display:inline-block}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:16px}.kpi{border:1px solid #eee;border-radius:14px;padding:10px;display:flex;flex-direction:column;align-items:center;gap:2px;text-align:center}
.kpi span{color:#666;font-size:11px}.kpi .n{font-size:18px;font-weight:800;fill:#151515}.kpi .grande{font-size:28px;font-weight:800;letter-spacing:-.02em;margin:14px 0 10px}
.fotos{display:grid;grid-template-columns:1fr 1fr;gap:12px}.fotos figure{margin:0;border-radius:14px;overflow:hidden;border:1px solid #eee}
.tira{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:2px;background:#eee}.tira img{width:100%;height:240px;object-fit:cover;display:block}
.fotos figcaption{padding:6px 10px;font-weight:700;font-size:11px;display:flex;justify-content:space-between}.fotos figcaption small{color:#888;font-weight:500}
table{width:100%;border-collapse:collapse}th{text-align:left;color:#888;font-weight:600;font-size:10px;text-transform:uppercase;letter-spacing:.06em;padding:6px 8px;border-bottom:1px solid #e5e5e5}
td{padding:7px 8px;border-bottom:1px solid #f1f1f1}td:not(:first-child),th:not(:first-child){text-align:right;font-variant-numeric:tabular-nums}
.bien{color:#15803d;font-weight:700}.mal{color:#b91c1c;font-weight:700}.neutro{color:#444;font-weight:600}
.dos{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;margin-top:14px}.caja{border:1px solid #eee;border-radius:14px;padding:12px}.caja h3{margin:0 0 6px;font-size:12px}
.grafico{width:100%;height:auto}.grafico .v{font-size:12px;font-weight:700;fill:#151515}.grafico .f{font-size:10px;fill:#888}
.rm{display:grid;grid-template-columns:minmax(0,140px) minmax(0,1fr) 128px;gap:10px;align-items:center;margin:7px 0}.barra{position:relative;height:14px;border-radius:7px;background:#f3f3f3}
.barra i,.barra b{position:absolute;top:0;bottom:0;left:0;border-radius:7px}.barra b{background:linear-gradient(90deg,#fdba74,#f97316)}.barra i{left:auto;width:3px;margin-left:-1.5px;top:-3px;bottom:-3px;border-radius:2px;background:#151515;z-index:1}
.rm em{font-style:normal;text-align:right;font-variant-numeric:tabular-nums;font-weight:700}.rm em small{display:block;color:#15803d}
.leyenda{color:#777;font-size:10px;margin-top:4px}.leyenda span{display:inline-block;width:10px;height:10px;border-radius:3px;vertical-align:-1px;margin:0 4px 0 10px}
.lista{margin:0;padding:0;list-style:none;display:grid;gap:4px}.lista li span:last-child{text-align:right}.lista li{display:flex;justify-content:space-between;gap:8px;border-bottom:1px dashed #eee;padding:4px 0}
.vacio{color:#999;font-style:italic}.pie{margin-top:26px;color:#999;font-size:10px;text-align:center}section{break-inside:avoid}`

export function informeEvolucionHtml(d: DatosInforme): string {
  const enPeriodo = (f: string) => f >= d.desde && f <= d.hasta
  const { antes, despues } = parEvaluaciones(d.evaluaciones, d.desde, d.hasta)
  const difs = antes && despues ? comparar(antes, despues) : []
  const evals = d.evaluaciones.filter(e => enPeriodo(e.fecha)).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const peso = evals.filter(e => e.peso_kg).map(e => ({ fecha: e.fecha, v: e.peso_kg! }))
  const grasa = evals.filter(e => e.grasa_pct).map(e => ({ fecha: e.fecha, v: e.grasa_pct! }))
  const rms = evolucionRm(d.tests, d.desde, d.hasta)
  const checks = d.checkins.filter(c => enPeriodo(c.fecha)).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const readiness = checks.length ? Math.round(checks.reduce((s, c) => s + c.puntaje, 0) / checks.length) : null
  const records = (d.progreso?.records || []).filter(r => enPeriodo(r.fecha))
  const zonas = Array.from(d.dolores.filter(x => enPeriodo(x.fecha)).reduce((m, x) => m.set(x.zona, Math.max(m.get(x.zona) || 0, x.intensidad)), new Map<string, number>()))
    .sort((a, b) => b[1] - a[1]).slice(0, 5)
  const fotosA = (antes?.fotos || []).filter(fotoOk), fotosD = (despues?.fotos || []).filter(fotoOk)
  const maxRm = Math.max(1, ...rms.map(r => Math.max(r.mejor, r.inicio)))
  const destacado = difs.find(x => x.clave === 'grasa_pct' && x.diff) || difs.find(x => x.clave === 'peso_kg' && x.diff) || null
  const colorReadiness = readiness === null ? '#999' : readiness >= 75 ? '#22c55e' : readiness >= 50 ? '#f59e0b' : '#ef4444'

  const figura = (e: { fecha: string } | null, fs: string[], t: string) => `<figure>${fs.length
    ? `<div class="tira">${fs.slice(0, 2).map(f => `<img src="${f}" alt="${t}">`).join('')}</div>`
    : '<p class="vacio" style="padding:48px 0;text-align:center;margin:0">Sin fotos</p>'}<figcaption>${t}<small>${e ? fecha(e.fecha) : ''}</small></figcaption></figure>`

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Evolución · ${esc(d.cliente.nombre)}</title><style>${CSS}</style></head><body>
<header class="portada">${fotoOk(d.cliente.foto_url) ? `<img src="${d.cliente.foto_url}" alt="">` : ''}<div><p class="eyebrow">Informe de evolución</p><h1>${esc(d.cliente.nombre)}</h1>
<p>${fecha(d.desde)} – ${fecha(d.hasta)}${d.cliente.objetivo ? ` · ${esc(d.cliente.objetivo)}` : ''}</p></div>
${destacado ? `<div class="destacado"><p class="eyebrow">${esc(destacado.etiqueta)}</p><b>${destacado.diff! > 0 ? '+' : ''}${num(destacado.diff!)} ${esc(destacado.unidad)}</b></div>` : ''}</header>
<div class="kpis">${anillo(d.progreso?.adherencia ?? null, 'Adherencia % (últimos 28 días)')}${anillo(readiness, 'Readiness promedio', colorReadiness)}
<div class="kpi"><div class="grande">${d.progreso ? num(d.progreso.diasTotal, 0) : '—'}</div><span>Días entrenados en total</span></div><div class="kpi"><div class="grande">${records.length}</div><span>Récords en el período</span></div></div>
${fotosA.length || fotosD.length ? `<section><h2>Antes y después</h2><div class="fotos">${figura(antes, fotosA, 'Antes')}${figura(despues, fotosD, 'Ahora')}</div></section>` : ''}
<section><h2>Medidas</h2>${difs.length
    ? `<table><thead><tr><th>Medida</th><th>${fecha(antes!.fecha)}</th><th>${fecha(despues!.fecha)}</th><th>Cambio</th></tr></thead><tbody>${difs.map(filaDiferencia).join('')}</tbody></table>`
    : `<p class="vacio">${despues ? 'Hace falta una evaluación anterior para comparar.' : 'Sin evaluaciones cargadas.'}</p>`}</section>
${peso.length > 1 || grasa.length > 1 ? `<section class="dos">${peso.length > 1 ? `<div class="caja"><h3>Peso</h3>${lineaSvg(peso, { unidad: ' kg' })}</div>` : ''}${grasa.length > 1 ? `<div class="caja"><h3>% graso</h3>${lineaSvg(grasa, { unidad: '%', color: '#8b5cf6' })}</div>` : ''}</section>` : ''}
<section><h2>Fuerza · 1RM estimado</h2>${rms.length ? '<p class="leyenda">Barra: el mejor del período · <span style="width:3px;background:#151515;margin-left:2px"></span> la marca de referencia al empezar</p>' + rms.map(r => `<div class="rm"><span>${esc(r.ejercicio)}</span><div class="barra"><i style="left:${(r.inicio / maxRm * 100).toFixed(1)}%" title="Referencia: ${num(r.inicio)} kg"></i><b style="width:${(r.mejor / maxRm * 100).toFixed(1)}%"></b></div>
<em>${num(r.mejor)} kg${r.pct ? `<small>${r.pct > 0 ? '+' : ''}${r.pct}% (desde ${num(r.inicio)})</small>` : ''}</em></div>`).join('')
    : '<p class="vacio">Sin tests de RM en el período.</p>'}</section>
<section class="dos"><div class="caja"><h3>Bienestar diario (readiness)</h3>${checks.length > 1 ? lineaSvg(checks.map(c => ({ fecha: c.fecha, v: c.puntaje })), { color: '#22c55e', min: 0, max: 100 }) : '<p class="vacio">Sin check-ins suficientes.</p>'}
${zonas.length ? `<p style="margin:8px 0 2px;color:#666">Molestias reportadas (intensidad máxima):</p><ul class="lista">${zonas.map(([z, i]) => `<li><span>${esc(z.replace(/_/g, ' '))}</span><b>${i}/10</b></li>`).join('')}</ul>` : ''}</div>
<div class="caja"><h3>Récords del período</h3>${records.length ? `<ul class="lista">${records.slice(-8).reverse().map(r => `<li><span>${esc(r.ejercicio)}</span><span>${r.tipo === 'reps' ? `${num(r.valor, 0)} reps` : `${num(r.valor)} kg${r.tipo === '1rm' ? ' (1RM)' : ''}`} · ${fecha(r.fecha)}</span></li>`).join('')}</ul>` : '<p class="vacio">Sin récords en el período.</p>'}</div></section>
<p class="pie">Generado el ${fecha(d.hasta)}${d.profe ? ` por ${esc(d.profe)}` : ''}. El 1RM es estimado y el % graso por cinta tiene un error típico de ±3–4 puntos: sirven para ver la tendencia.</p>
</body></html>`
}

/** El resumen corto para mandar por WhatsApp junto al PDF. */
export function resumenWhatsapp(d: DatosInforme): string {
  const { antes, despues } = parEvaluaciones(d.evaluaciones, d.desde, d.hasta)
  const difs = antes && despues ? comparar(antes, despues).filter(x => x.diff && ['peso_kg', 'grasa_pct', 'masa_magra_kg', 'perimetro_cintura'].includes(x.clave)) : []
  const rms = evolucionRm(d.tests, d.desde, d.hasta).filter(r => r.pct > 0).slice(0, 3)
  const lineas = [`¡Hola ${d.cliente.nombre.split(' ')[0]}! Te paso tu informe de evolución (${fecha(d.desde)} – ${fecha(d.hasta)}) 💪`]
  for (const x of difs) lineas.push(`• ${x.etiqueta}: ${x.diff! > 0 ? '+' : ''}${num(x.diff!)} ${x.unidad}`)
  for (const r of rms) lineas.push(`• ${r.ejercicio}: +${r.pct}% de fuerza`)
  if (d.progreso?.adherencia != null) lineas.push(`• Adherencia: ${d.progreso.adherencia}%`)
  return lineas.join('\n')
}
