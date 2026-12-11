'use client'
import { etiquetaReps, type PlanSesion } from '@/lib/fitness/sesiones'
import { textoUltimaVez, type UltimaVez } from '@/lib/fitness/entreno'
import { ETIQUETA_SERIE, textoRealizado, type ExtraSerie, type ExtrasSesion } from '@/lib/fitness/seriesExtra'
import { zonaIntensidad } from '@/lib/fitness/intensidad'
import { ETIQUETA_BLOQUE, modoBloque, resumenBloque } from '@/lib/fitness/bloques'
import { miniaturaDe } from '@/lib/fitness/miniatura'
import { fotosDelMovimiento, resolverImagenAnterior } from '@/lib/fitness/imagenes'
import FotoMovimiento from './FotoMovimiento'

/** % del RM con su color de zona (verde, amarillo, naranja, rojo) y el texto: el color nunca va solo. */
export function ZonaChip({ pct }: { pct: number | null | undefined }) {
  const z = zonaIntensidad(pct)
  if (!z) return null
  return <span className={`fit-zona-chip fit-zona-${z.zona}`} title={`Intensidad ${z.etiqueta.toLowerCase()}`}>{z.icono} {pct}% RM</span>
}

export function VideoEjercicio({ url, tipo, nombre }: { url?: string | null; tipo?: string | null; nombre?: string | null }) {
  url = resolverImagenAnterior(url)
  if (!url || !/^https:\/\//.test(url)) return null
  const fotos = fotosDelMovimiento(url)
  if (fotos.length === 2) return <FotoMovimiento key={url} fotos={fotos} nombre={nombre || 'Ejercicio'} />
  if (/\.(gif|webp|png|jpe?g)(\?|$)/i.test(url)) return <img className="fit-exercise-gif" loading="lazy" decoding="async" src={url} alt={`Cómo se hace: ${nombre}`} />
  if (tipo === 'UPLOAD') return <video className="fit-exercise-video" controls playsInline preload="metadata" src={url} aria-label={`Video de ${nombre}`} />
  return <a className="fit-video-link" href={url} target="_blank" rel="noopener noreferrer">▶ Ver técnica en video</a>
}
/** Cuadrito con la imagen del ejercicio, para el constructor: no reproduce, solo muestra qué es. */
export function MiniaturaEjercicio({ url, tipo, nombre }: { url?: string | null; tipo?: string | null; nombre?: string | null }) {
  const m = miniaturaDe(url, tipo)
  if (!m) return null
  return m.tipo === 'video'
    ? <span className="fit-miniatura" role="img" aria-label={`Video de ${nombre}`} title={nombre || 'Video'}>▶</span>
    : <img className="fit-miniatura" loading="lazy" src={m.src} alt={`Vista previa de ${nombre}`} />
}
/** La foto del ejercicio con su objetivo al costado (debajo en pantallas angostas). */
export function MediaConObjetivo({ url, tipo, nombre, objetivo, descripcion }: { url?: string | null; tipo?: string | null; nombre?: string | null; objetivo?: string | null; descripcion?: string | null }) {
  const texto = objetivo?.trim(), como = descripcion?.trim()
  if (!texto && !como) return <VideoEjercicio url={url} tipo={tipo} nombre={nombre} />
  return <div className="fit-media-objetivo"><VideoEjercicio url={url} tipo={tipo} nombre={nombre} />
    <aside className="fit-objetivo-ej">
      {texto && <><strong>🎯 Qué buscamos</strong><p>{texto}</p></>}
      {como && <><strong className={texto ? 'fit-objetivo-sep' : undefined}>📋 Cómo se hace</strong><p className="fit-prewrap">{como}</p></>}
    </aside></div>
}
export default function SesionVista({ plan, extras, ultimas }: { plan: PlanSesion; extras?: ExtrasSesion | null; ultimas?: UltimaVez[] | null }) {
  const asistido = new Set((extras?.ejercicios ?? []).filter(x => x.asistido).map(x => x.id))
  return <section className="fit-card"><h2>{plan.titulo}</h2><p>{plan.objetivo}{plan.duracion_plan_min ? ` · ${plan.duracion_plan_min} min` : ''}</p>
    {extras?.ajuste && <p className="fit-aviso">🫶 La hizo con el ajuste por bienestar bajo: {extras.ajuste}</p>}
    {plan.bloques.map((b, i) => <section key={b.id || i} className="fit-block"><h3>{ETIQUETA_BLOQUE[b.tipo]}{b.nombre ? ` · ${b.nombre}` : ''}</h3>{resumenBloque(b) && <p className="fit-bloque-resumen">⏱ {resumenBloque(b)}</p>}{b.notas && <p>{b.notas}</p>}
      {b.ejercicios.map((e, j) => { const ult = ultimas?.find(u => u.ejercicio_id === e.ejercicio_id); return <article key={e.id || j} className="fit-exercise"><h3>{e.nombre || `Ejercicio ${e.ejercicio_id}`}</h3>{ult && <p className="fit-ultima">{textoUltimaVez(ult)}</p>}<MediaConObjetivo url={e.video_url} tipo={e.video_tipo} nombre={e.nombre} objetivo={e.objetivo} descripcion={e.descripcion} />
        {modoBloque(b) === 'series' && <p>{e.superserie_grupo && `Grupo ${e.superserie_grupo} · `}Descanso: {e.descanso_seg}s entre series{e.descanso_post_seg != null && ` · ${e.descanso_post_seg}s al terminar`} {e.tempo && `· Tempo ${e.tempo}`}</p>}<p>{e.notas_profe}</p>
        {(() => { const cambio = extras?.reemplazos.find(x => x.sesion_ejercicio_id === e.id); return cambio ? <p className="fit-aviso">🔁 Lo cambió por máquina ocupada · el plan tenía <strong>{cambio.original}</strong></p> : null })()}
        {(() => { const nota = extras?.notas_hoy.find(x => x.sesion_ejercicio_id === e.id); return nota ? <p className="fit-prewrap">📝 Anotó: “{nota.texto}”</p> : null })()}
        <ol className="fit-series-summary">{e.series.map((r, k) => { const real = (r as any).real
          return <li key={r.id || k}>{modoBloque(b) === 'series' ? `${ETIQUETA_SERIE[r.tipo] ?? r.tipo}: ` : ''}{etiquetaReps(r.reps_obj)}{r.kg_obj !== null ? ` · ${r.kg_obj} kg` : ''}{r.rir_obj !== null ? ` · RIR ${r.rir_obj}` : ''}{r.rpe_obj !== null ? ` · RPE ${r.rpe_obj}` : ''}{r.pct_1rm !== null && <> · <ZonaChip pct={r.pct_1rm} /></>}
            {real && <strong className="fit-done"> → hizo {textoRealizado(Number(real.kg), real.reps, real.extra as ExtraSerie | null, asistido.has(e.ejercicio_id))}{real.rir !== null ? ` · RIR ${Number(real.rir)}` : ''}</strong>}</li> })}</ol>
        {(e as any).rpe_real && <p>Le costó: RPE {Number((e as any).rpe_real)}</p>}
      </article> })}
    </section>)}
  </section>
}
