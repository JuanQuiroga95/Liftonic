'use client'
import { useMemo, useState } from 'react'
import { parseLocalDate } from '@/lib/localDate'
import { ETIQUETA_MOMENTO } from '@/lib/fitness/nutricion'
import {
  calcularMeta, momentosDelDia, testNutriSchema, KG_SEMANA, ETIQUETA_TRABAJO, ETIQUETA_RESTRICCION, ETIQUETA_DIETA,
  TRABAJOS, DIETAS, RESTRICCIONES, type TestNutri, type MetaNutri,
} from '@/lib/fitness/metaNutri'
import { fitApi, mensajeError } from './api'

type Borrador = Partial<Omit<TestNutri, 'edad' | 'altura' | 'peso' | 'peso_objetivo' | 'grasa_pct'>> & { edad?: string; altura?: string; peso?: string; peso_objetivo?: string; grasa_pct?: string }
export type Sugeridos = { edad?: number | null; sexo?: 'masculino' | 'femenino' | null; peso?: number | null; grasa_pct?: number | null }
const n = (v?: string) => v === undefined || v.trim() === '' ? null : Number(v.replace(',', '.'))
const txt = (v: number | null | undefined) => v === null || v === undefined ? '' : String(v)
const miles = (v: number) => v.toLocaleString('es-AR')

const OBJETIVOS = [
  ['perder', '🔥', 'Bajar grasa', 'Perder peso cuidando el músculo'],
  ['mantener', '⚖️', 'Mantener', 'Sostener mi peso y comer mejor'],
  ['recomponer', '🔁', 'Recomposición', 'Bajar grasa y ganar músculo a la vez'],
  ['ganar', '💪', 'Ganar músculo', 'Subir de peso de forma limpia'],
] as const

/**
 * Test de nutrición estilo Fitia: una pregunta por pantalla y, al final, la franja de calorías y los
 * macros. Lo hace el cliente al entrar a Nutrición; el profe puede verlo y rehacerlo por él.
 */
export default function TestNutricion({ hoy, inicial, sugeridos, clienteId, onListo, onCerrar }: {
  hoy: string; inicial?: TestNutri | null; sugeridos?: Sugeridos; clienteId?: number
  onListo: (perfil: { respuestas: TestNutri; meta: MetaNutri }) => void; onCerrar?: () => void
}) {
  const [b, setB] = useState<Borrador>(() => inicial
    ? { ...inicial, edad: txt(inicial.edad), altura: txt(inicial.altura), peso: txt(inicial.peso), peso_objetivo: txt(inicial.peso_objetivo), grasa_pct: txt(inicial.grasa_pct) }
    : { sexo: sugeridos?.sexo ?? undefined, edad: txt(sugeridos?.edad), peso: txt(sugeridos?.peso), grasa_pct: txt(sugeridos?.grasa_pct), ritmo: 'moderado', minutos_entreno: 60, intensidad: 'moderada', comidas: 3, snacks: 1, dieta: 'omnivora', restricciones: [] })
  const [paso, setPaso] = useState(0)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const cambiar = (c: Borrador) => setB(v => ({ ...v, ...c }))
  const conMeta = b.objetivo === 'perder' || b.objetivo === 'ganar'

  const respuestas = useMemo(() => testNutriSchema.safeParse({
    ...b, edad: n(b.edad), altura: n(b.altura), peso: n(b.peso), grasa_pct: n(b.grasa_pct),
    peso_objetivo: conMeta ? n(b.peso_objetivo) : null,
  }), [b, conMeta])
  const meta = respuestas.success ? calcularMeta(respuestas.data, hoy) : null

  const enRango = (v: string | undefined, min: number, max: number) => { const x = n(v); return x !== null && x >= min && x <= max }
  const pasos: { clave: string; titulo: string; ayuda?: string; listo: boolean; cuerpo: React.ReactNode }[] = [
    { clave: 'objetivo', titulo: '¿Cuál es tu objetivo?', listo: !!b.objetivo, cuerpo: <div className="fit-tn-opciones">
      {OBJETIVOS.map(([k, icono, t, d]) => <Opcion key={k} activa={b.objetivo === k} onClick={() => { cambiar({ objetivo: k }); setPaso(p => p + 1) }} icono={icono} titulo={t} detalle={d} />)}</div> },
    { clave: 'sexo', titulo: '¿Cuál es tu sexo biológico?', ayuda: 'Lo usamos solo para la fórmula del gasto en reposo.', listo: !!b.sexo, cuerpo: <div className="fit-tn-opciones fit-tn-dos">
      {([['masculino', '♂', 'Masculino'], ['femenino', '♀', 'Femenino']] as const).map(([k, i, t]) => <Opcion key={k} activa={b.sexo === k} onClick={() => { cambiar({ sexo: k }); setPaso(p => p + 1) }} icono={i} titulo={t} />)}</div> },
    { clave: 'cuerpo', titulo: 'Contanos de tu cuerpo', ayuda: sugeridos?.peso ? 'Precargamos tu peso de la última evaluación de tu profe.' : undefined,
      listo: enRango(b.edad, 18, 100) && enRango(b.altura, 120, 230) && enRango(b.peso, 30, 300) && (!b.grasa_pct?.trim() || enRango(b.grasa_pct, 3, 60)), cuerpo: <div className="fit-tn-campos">
      <Numero etiqueta="Edad" unidad="años" valor={b.edad} min={18} max={100} onCambio={edad => cambiar({ edad })} />
      <Numero etiqueta="Altura" unidad="cm" valor={b.altura} min={120} max={230} onCambio={altura => cambiar({ altura })} />
      <Numero etiqueta="Peso actual" unidad="kg" valor={b.peso} min={30} max={300} decimal onCambio={peso => cambiar({ peso })} />
      <Numero etiqueta="% de grasa" unidad="%" valor={b.grasa_pct} min={3} max={60} decimal onCambio={grasa_pct => cambiar({ grasa_pct })} ayuda="Opcional. Si te lo midieron, el cálculo es más preciso. Si no sabés, dejalo vacío." />
    </div> },
    ...(conMeta ? [{ clave: 'meta', titulo: b.objetivo === 'perder' ? '¿A qué peso querés llegar?' : '¿Hasta qué peso querés subir?',
      listo: !b.peso_objetivo?.trim() || (enRango(b.peso_objetivo, 30, 300) && (b.objetivo === 'perder' ? n(b.peso_objetivo)! < n(b.peso)! : n(b.peso_objetivo)! > n(b.peso)!)), cuerpo: <>
      <div className="fit-tn-campos"><Numero etiqueta="Peso objetivo (opcional)" unidad="kg" valor={b.peso_objetivo} min={30} max={300} decimal onCambio={peso_objetivo => cambiar({ peso_objetivo })} /></div>
      <p className="fit-tn-sub">¿A qué ritmo?</p>
      <div className="fit-tn-opciones fit-tn-tres">{(['suave', 'moderado', 'rapido'] as const).map(r => <Opcion key={r} activa={b.ritmo === r} onClick={() => cambiar({ ritmo: r })}
        icono={r === 'suave' ? '🐢' : r === 'moderado' ? '🚶' : '🏃'} titulo={r === 'rapido' ? 'Rápido' : r[0].toUpperCase() + r.slice(1)} detalle={`${String(KG_SEMANA[b.objetivo as 'perder' | 'ganar'][r]).replace('.', ',')} kg/semana`} />)}</div>
    </> }] : []),
    { clave: 'trabajo', titulo: '¿Cómo es tu día a día?', ayuda: 'Sin contar el entrenamiento.', listo: !!b.trabajo, cuerpo: <div className="fit-tn-opciones">
      {TRABAJOS.map((k, i) => <Opcion key={k} activa={b.trabajo === k} onClick={() => { cambiar({ trabajo: k }); setPaso(p => p + 1) }} icono={['🪑', '🧍', '🚶', '🏗️'][i]} titulo={ETIQUETA_TRABAJO[k][0]} detalle={ETIQUETA_TRABAJO[k][1]} />)}</div> },
    { clave: 'entreno', titulo: '¿Cuánto entrenás?', listo: b.entrenos_semana !== undefined, cuerpo: <>
      <p className="fit-tn-sub">Días por semana</p>
      <div className="fit-tn-chips">{[0, 1, 2, 3, 4, 5, 6, 7].map(d => <button type="button" key={d} aria-pressed={b.entrenos_semana === d} onClick={() => cambiar({ entrenos_semana: d })}>{d}</button>)}</div>
      {!!b.entrenos_semana && <>
        <p className="fit-tn-sub">Duración de cada sesión</p>
        <div className="fit-tn-chips">{[30, 45, 60, 75, 90, 120].map(m => <button type="button" key={m} aria-pressed={b.minutos_entreno === m} onClick={() => cambiar({ minutos_entreno: m })}>{m}′</button>)}</div>
        <p className="fit-tn-sub">Intensidad</p>
        <div className="fit-tn-opciones fit-tn-tres">{([['suave', '🙂', 'Suave', 'Movilidad, técnica'], ['moderada', '😤', 'Moderada', 'Fuerza, funcional'], ['intensa', '🥵', 'Intensa', 'HIIT, crossfit, deporte']] as const).map(([k, i, t, d]) =>
          <Opcion key={k} activa={b.intensidad === k} onClick={() => cambiar({ intensidad: k })} icono={i} titulo={t} detalle={d} />)}</div></>}
    </> },
    { clave: 'comidas', titulo: '¿Cuántas comidas hacés por día?', ayuda: 'Así armamos tu diario: cargás cada comida por separado.', listo: true, cuerpo: <>
      <p className="fit-tn-sub">Comidas principales</p>
      <div className="fit-tn-chips">{[2, 3, 4].map(c => <button type="button" key={c} aria-pressed={b.comidas === c} onClick={() => cambiar({ comidas: c })}>{c}</button>)}</div>
      <p className="fit-tn-sub">Snacks o colaciones</p>
      <div className="fit-tn-chips">{[0, 1, 2].map(c => <button type="button" key={c} aria-pressed={b.snacks === c} onClick={() => cambiar({ snacks: c })}>{c}</button>)}</div>
      <ol className="fit-tn-dia">{momentosDelDia(b.comidas, b.snacks).map(m => <li key={m}>{ETIQUETA_MOMENTO[m]}</li>)}</ol>
    </> },
    { clave: 'dieta', titulo: '¿Cómo comés?', listo: true, cuerpo: <>
      <div className="fit-tn-chips fit-tn-chips-texto">{DIETAS.map(d => <button type="button" key={d} aria-pressed={b.dieta === d} onClick={() => cambiar({ dieta: d })}>{ETIQUETA_DIETA[d]}</button>)}</div>
      <p className="fit-tn-sub">¿Algo que no puedas comer?</p>
      <div className="fit-tn-chips fit-tn-chips-texto">{RESTRICCIONES.map(r => { const on = b.restricciones?.includes(r)
        return <button type="button" key={r} aria-pressed={!!on} onClick={() => cambiar({ restricciones: on ? b.restricciones!.filter(x => x !== r) : [...(b.restricciones || []), r] })}>{ETIQUETA_RESTRICCION[r]}</button> })}</div>
    </> },
  ]
  const final = paso >= pasos.length
  const actual = pasos[Math.min(paso, pasos.length - 1)]

  async function guardar() {
    if (!respuestas.success || guardando) return
    setGuardando(true); setError('')
    try {
      const d = await fitApi('nutricion/perfil', 'PUT', { hoy, respuestas: respuestas.data, ...(clienteId && { cliente_id: clienteId }) })
      onListo(d.perfil)
    } catch (e) { setError(mensajeError(e)) } finally { setGuardando(false) }
  }

  return <section className="fit-card fit-tn" aria-live="polite">
    <div className="fit-tn-top">
      {paso > 0 && <button type="button" className="fit-tn-atras" aria-label="Atrás" onClick={() => setPaso(p => p - 1)}>←</button>}
      <div className="fit-tn-barra" role="progressbar" aria-valuemin={0} aria-valuemax={pasos.length} aria-valuenow={Math.min(paso, pasos.length)} aria-label="Avance del test"><span style={{ width: `${Math.min(100, paso / pasos.length * 100)}%` }} /></div>
      {onCerrar && <button type="button" className="fit-tn-atras" aria-label="Cerrar test" onClick={onCerrar}>×</button>}
    </div>
    {!final ? <div key={actual.clave} className="fit-tn-paso">
      <p className="fit-eyebrow">Paso {paso + 1} de {pasos.length}</p>
      <h2>{actual.titulo}</h2>{actual.ayuda && <p className="fit-nota">{actual.ayuda}</p>}
      {actual.cuerpo}
      <button type="button" className="fit-primary fit-tn-seguir" disabled={!actual.listo} onClick={() => setPaso(p => p + 1)}>Continuar</button>
    </div> : meta && respuestas.success ? <Resultado meta={meta} t={respuestas.data} hoy={hoy} guardando={guardando} error={error} onGuardar={guardar} onRevisar={() => setPaso(0)} />
      : <div className="fit-tn-paso"><p role="alert">Falta completar algún dato.</p><button type="button" onClick={() => setPaso(0)}>Revisar respuestas</button></div>}
  </section>
}

function Opcion({ activa, onClick, icono, titulo, detalle }: { activa: boolean; onClick: () => void; icono: string; titulo: string; detalle?: string }) {
  return <button type="button" className="fit-tn-opcion" aria-pressed={activa} onClick={onClick}>
    <span className="fit-tn-icono" aria-hidden>{icono}</span><span><strong>{titulo}</strong>{detalle && <small>{detalle}</small>}</span></button>
}
function Numero({ etiqueta, unidad, valor, min, max, decimal, ayuda, onCambio }: { etiqueta: string; unidad: string; valor?: string; min: number; max: number; decimal?: boolean; ayuda?: string; onCambio: (v: string) => void }) {
  const x = n(valor), fuera = x !== null && (x < min || x > max)
  return <label className="fit-tn-numero">{etiqueta}
    <span><input inputMode={decimal ? 'decimal' : 'numeric'} value={valor ?? ''} aria-invalid={fuera} onChange={e => onCambio(e.target.value.replace(/[^\d.,]/g, ''))} /><em>{unidad}</em></span>
    {fuera ? <small className="fit-error">Entre {min} y {max} {unidad}</small> : ayuda && <small>{ayuda}</small>}</label>
}

/** Pantalla final: la franja, cómo se compara con el mantenimiento, los macros y cuándo llegaría a su meta. */
export function Resultado({ meta, t, hoy, guardando, error, onGuardar, onRevisar }: { meta: MetaNutri; t: TestNutri; hoy: string; guardando?: boolean; error?: string; onGuardar?: () => void; onRevisar?: () => void }) {
  const macros = [['prot', 'Proteínas', meta.prot_g, 4], ['carb', 'Carbos', meta.carb_g, 4], ['grasa', 'Grasas', meta.grasa_g, 9]] as const
  const dif = meta.kcal - meta.mantenimiento
  const fecha = meta.fecha_meta && parseLocalDate(meta.fecha_meta)
  return <div className="fit-tn-paso fit-tn-resultado">
    <p className="fit-eyebrow">Objetivo diario</p>
    <p className="fit-tn-franja"><strong>{miles(meta.kcal_min)} – {miles(meta.kcal_max)}</strong><span>kcal por día</span></p>
    <p className="fit-nota">Apuntá a <b>{miles(meta.kcal)} kcal</b>. Un día dentro de la franja es un día bien hecho.</p>
    <div className="fit-tn-escala">
      <div><span>Reposo</span><b>{miles(meta.reposo)}</b></div>
      <div><span>Mantenimiento</span><b>{miles(meta.mantenimiento)}</b></div>
      <div className={dif < 0 ? 'fit-tn-menos' : dif > 0 ? 'fit-tn-mas' : ''}><span>{dif < 0 ? 'Déficit' : dif > 0 ? 'Superávit' : 'Objetivo'}</span><b>{dif ? `${dif > 0 ? '+' : '−'}${miles(Math.abs(dif))}` : miles(meta.kcal)}</b></div>
    </div>
    <div className="fit-macro-tiles fit-tn-macros">{macros.map(([k, nombre, g, kc]) => <div key={k} className={`fit-macro-tile fit-m-${k}`}><strong>{g} g</strong><span>{nombre} · {Math.round(g * kc / meta.kcal * 100)}%</span></div>)}</div>
    {fecha && t.peso_objetivo && <p className="fit-tn-fecha">🎯 Llegarías a <b>{String(t.peso_objetivo).replace('.', ',')} kg</b> cerca del <b>{fecha.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', ...(fecha.getFullYear() !== parseLocalDate(hoy).getFullYear() && { year: 'numeric' }) })}</b> ({String(meta.kg_semana).replace('.', ',')} kg por semana).</p>}
    {meta.avisos.map(a => <p key={a} className="fit-aviso">{a}</p>)}
    <details className="fit-tn-como"><summary>Cómo lo calculamos</summary>
      <p>Gasto en reposo con {meta.formula === 'katch' ? 'Katch–McArdle (usa la masa magra)' : 'Mifflin–St Jeor'}, más la actividad diaria y el gasto de {t.entrenos_semana} entrenamiento{t.entrenos_semana === 1 ? '' : 's'} por semana.
        {t.objetivo === 'perder' ? ' Para bajar restamos un déficit según el ritmo (1 kg de grasa ≈ 7.700 kcal), sin pasar el 25 % del gasto ni bajar del reposo.' : t.objetivo === 'ganar' ? ' Para ganar sumamos un superávit chico, así lo que sube es mayormente músculo.' : t.objetivo === 'recomponer' ? ' Para recomponer usamos un déficit leve (8 %) con proteína alta.' : ''}
        {' '}Proteína de {String(Math.round(meta.prot_g / t.peso * 10) / 10).replace('.', ',')} g por kg, grasas alrededor del 27 % y el resto carbohidratos.</p>
      <p>Es una estimación: si en 2–3 semanas el peso no se mueve como se esperaba, el profe lo ajusta.</p></details>
    {error && <p role="alert" className="fit-error">{error}</p>}
    {onGuardar && <button type="button" className="fit-primary fit-tn-seguir" disabled={guardando} onClick={onGuardar}>{guardando ? 'Guardando…' : 'Empezar con este objetivo'}</button>}
    {onRevisar && <button type="button" className="fit-tn-link" onClick={onRevisar}>Revisar respuestas</button>}
  </div>
}
