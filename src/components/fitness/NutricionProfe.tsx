'use client'
import { useEffect, useState } from 'react'
import { achicarImagen } from '@/lib/imagen'
import { todayLocal, addDays, parseLocalDate } from '@/lib/localDate'
import { MOMENTOS, ETIQUETA_MOMENTO, pctObjetivo } from '@/lib/fitness/nutricion'
import { lunesDe } from '@/lib/fitness/sesiones'
import { formatoKg } from '@/lib/fitness/entreno'
import { fitApi, mensajeError } from './api'
import CalculadoraEnergia from './CalculadoraEnergia'
import { usePlanFit, AvisoPremium } from './planFit'
import type { IngredienteCompra } from '@/lib/fitness/compras'
import TestNutricion, { Resultado, type Sugeridos } from './TestNutricion'
import { ETIQUETA_OBJETIVO, ETIQUETA_TRABAJO, ETIQUETA_DIETA, ETIQUETA_RESTRICCION, type TestNutri, type MetaNutri } from '@/lib/fitness/metaNutri'

type Comida = { momento: typeof MOMENTOS[number]; titulo: string; descripcion: string; porciones: string; foto_url: string; alternativas: string[]; ingredientes?: IngredienteCompra[] }
const objVacio = () => ({ kcal_obj: '', prot_g: '', carb_g: '', grasa_g: '' })
const vacio = () => ({ desde: todayLocal(), hasta: '', kcal_obj: '', prot_g: '', carb_g: '', grasa_g: '', por_dia: false, entreno: objVacio(), guia: '', comidas: [] as Comida[] })
type Form = ReturnType<typeof vacio>
const aObj = (o: any) => ({ kcal_obj: o?.kcal_obj ?? '', prot_g: o?.prot_g ?? '', carb_g: o?.carb_g ?? '', grasa_g: o?.grasa_g ?? '' })
const aForm = (p: any): Form => ({ desde: todayLocal(), hasta: '', ...aObj(p), por_dia: !!p.obj_entreno?.kcal_obj, entreno: aObj(p.obj_entreno), guia: p.guia || '', comidas: p.comidas || [] })
const num = (v: any) => v === '' || v === null ? null : Number(String(v).replace(',', '.'))
const CAMPOS_OBJ = [['kcal_obj', 'kcal'], ['prot_g', 'Proteínas g'], ['carb_g', 'Carbohidratos g'], ['grasa_g', 'Grasas g']] as const
// Punto de partida para los días de entreno: misma proteína y grasa, +~15 % de kcal puestas en
// carbohidratos. El profe lo ajusta; es solo para no arrancar de cero.
function sugerirEntreno(f: { kcal_obj: any; prot_g: any; carb_g: any; grasa_g: any }) {
  const k = num(f.kcal_obj), c = num(f.carb_g)
  if (!k) return objVacio()
  const extra = Math.round(k * 0.15 / 10) * 10
  return { kcal_obj: String(k + extra), prot_g: String(f.prot_g ?? ''), carb_g: c ? String(Math.round(c + extra / 4)) : '', grasa_g: String(f.grasa_g ?? '') }
}
const corta = (f: string) => parseLocalDate(f).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' })

/** El profe elige si este cliente puede escanear platos y registrar escribiendo con IA (cuesta por uso). */
function IaCliente({ clienteId }: { clienteId: number }) {
  const [d, setD] = useState<any>(null)
  const [error, setError] = useState('')
  useEffect(() => { fitApi(`nutricion/foto?cliente_id=${clienteId}`).then(setD).catch(() => setD(null)) }, [clienteId])
  if (!d) return null
  async function cambiar() {
    const habilitada = !d.cliente
    setD({ ...d, cliente: habilitada }); setError('')
    try { await fitApi('nutricion/foto', 'PATCH', { cliente_id: clienteId, habilitada }) } catch (e) { setD({ ...d }); setError(mensajeError(e)) }
  }
  return <section className="fit-card">
    <div className="fit-header"><h2>📷 Escaneo de comidas con IA</h2>
      <label className="fit-toggle"><input type="checkbox" checked={!!d.cliente} disabled={!d.profe} onChange={cambiar} /> {d.cliente ? 'Habilitado para este cliente' : 'Deshabilitado para este cliente'}</label></div>
    <p className="fit-nota">Con la IA el cliente saca una foto del plato o escribe lo que comió y se carga solo. Habilitalo solo a quien lo necesite para controlar el costo.
      {' '}Tope diario: {d.topes.fotos} fotos y {d.topes.textos} textos. Últimos 30 días: {d.uso30.fotos} fotos y {d.uso30.textos} textos.</p>
    {!d.profe && <p className="fit-aviso">Tu cuenta todavía no tiene la IA habilitada: pedísela a Master.</p>}
    {!d.configurada && <p className="fit-aviso">Falta configurar la clave de la IA en el servidor.</p>}
    {error && <p role="alert" className="fit-error">{error}</p>}
  </section>
}

export default function NutricionProfe({ clienteId }: { clienteId: number }) {
  const [plan, setPlan] = useState<any>(null)
  const [menor, setMenor] = useState(false)
  const [form, setForm] = useState<Form | null>(null)
  const [plantillas, setPlantillas] = useState<any[]>([])
  const [nombrePlantilla, setNombrePlantilla] = useState('')
  const [semana, setSemana] = useState(lunesDe(todayLocal()))
  const [dias, setDias] = useState<any[] | null>(null)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const { tiene, rol } = usePlanFit()
  const conContador = tiene('contador')
  const [test, setTest] = useState<{ perfil: { respuestas: TestNutri; meta: MetaNutri; updated_at?: string } | null; sugeridos: Sugeridos; menor: boolean } | null>(null)
  const [haciendoTest, setHaciendoTest] = useState(false)
  useEffect(() => { setTest(null); fitApi(`nutricion/perfil?cliente_id=${clienteId}&hoy=${todayLocal()}`).then(setTest).catch(() => setTest(null)) }, [clienteId])
  // La franja del test pasa al plan como punto de partida: el profe la ajusta y guarda.
  const usarTest = (m: MetaNutri) => setForm(f => ({ ...(f || (plan ? aForm(plan) : vacio())), kcal_obj: String(m.kcal), prot_g: String(m.prot_g), carb_g: String(m.carb_g), grasa_g: String(m.grasa_g) }))
  const cargarPlan = () => Promise.all([fitApi(`nutricion/plan?cliente_id=${clienteId}&hoy=${todayLocal()}`), fitApi('nutricion/plantillas')]).then(([p, t]) => { setPlan(p.plan); setMenor(p.menor); setPlantillas(t.plantillas) })
  useEffect(() => { cargarPlan().catch(e => setError(mensajeError(e))) }, [clienteId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!conContador) return; setDias(null); fitApi(`nutricion/semana?cliente_id=${clienteId}&semana=${semana}`).then(d => setDias(d.dias)).catch(e => setError(mensajeError(e))) }, [clienteId, semana, conContador])
  const datos = (f: Form) => ({ desde: f.desde, hasta: f.hasta || null, kcal_obj: num(f.kcal_obj), prot_g: num(f.prot_g), carb_g: num(f.carb_g), grasa_g: num(f.grasa_g),
    obj_entreno: f.por_dia && tiene('objetivos_dia') && num(f.entreno.kcal_obj) ? { kcal_obj: num(f.entreno.kcal_obj), prot_g: num(f.entreno.prot_g), carb_g: num(f.entreno.carb_g), grasa_g: num(f.entreno.grasa_g) } : null, guia: f.guia, comidas: f.comidas.map(c => ({ ...c, alternativas: c.alternativas.map(a => a.trim()).filter(Boolean) })) })
  async function guardar(e: React.FormEvent) {
    e.preventDefault(); if (!form) return
    try { await fitApi('nutricion/plan', 'POST', { cliente_id: clienteId, ...datos(form) }); setForm(null); setAviso('Plan guardado. El anterior quedó en el historial.'); await cargarPlan() } catch (e) { setError(mensajeError(e)) }
  }
  const comida = (i: number, cambio: Partial<Comida>) => form && setForm({ ...form, comidas: form.comidas.map((c, j) => j === i ? { ...c, ...cambio } : c) })
  return <section className="fit-nutri">
    <IaCliente clienteId={clienteId} />
    {error && <p role="alert" className="fit-error">{error}</p>}{aviso && <p role="status">{aviso}</p>}
    {menor && <p className="fit-aviso">Cliente menor de edad: ve el plan como guía, sin calorías ni macros. Evitá prescribir dietas restrictivas.</p>}
    {test && !test.menor && !form && (haciendoTest
      ? <TestNutricion hoy={todayLocal()} clienteId={clienteId} inicial={test.perfil?.respuestas} sugeridos={test.sugeridos} onCerrar={() => setHaciendoTest(false)}
        onListo={p => { setTest({ ...test, perfil: p }); setHaciendoTest(false); setAviso('Test guardado. El cliente ya ve su objetivo.') }} />
      : <TestCliente perfil={test.perfil} onUsar={usarTest} onHacer={() => setHaciendoTest(true)} planConKcal={!!plan?.kcal_obj} />)}

    {!form && <section className="fit-card"><div className="fit-header"><h2>Plan alimentario</h2><div className="fit-actions">
        <button className="fit-primary" onClick={() => setForm(plan ? aForm(plan) : vacio())}>{plan ? 'Nuevo plan (desde el actual)' : 'Crear plan'}</button>
        {!!plantillas.length && <select aria-label="Usar plantilla" value="" onChange={e => { const p = plantillas.find(x => x.id === Number(e.target.value)); if (p) setForm(aForm(p.datos)) }}><option value="">Usar plantilla…</option>{plantillas.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>}</div></div>
      {plan ? <><p>Vigente desde {parseLocalDate(plan.desde).toLocaleDateString('es-AR')}{plan.hasta && ` hasta ${parseLocalDate(plan.hasta).toLocaleDateString('es-AR')}`}{plan.kcal_obj ? ` · ${plan.kcal_obj} kcal` : ' · guía cualitativa'}{plan.prot_g ? ` · P ${plan.prot_g} g` : ''}{plan.carb_g ? ` · C ${plan.carb_g} g` : ''}{plan.grasa_g ? ` · G ${plan.grasa_g} g` : ''}{plan.obj_entreno?.kcal_obj ? ` (descanso) · entreno: ${plan.obj_entreno.kcal_obj} kcal${plan.obj_entreno.carb_g ? ` · C ${plan.obj_entreno.carb_g} g` : ''}` : ''}</p>
        <ul>{plan.comidas.map((c: Comida, i: number) => <li key={i}>{ETIQUETA_MOMENTO[c.momento]}: {c.titulo}</li>)}</ul></> : <p>Este cliente todavía no tiene plan.</p>}</section>}

    {form && <form className="fit-card fit-form" onSubmit={guardar}><h2>Plan alimentario</h2>
      {!menor && test?.perfil && <p className="fit-nota">Test del cliente: {test.perfil.meta.kcal} kcal · P {test.perfil.meta.prot_g} g · C {test.perfil.meta.carb_g} g · G {test.perfil.meta.grasa_g} g <button type="button" onClick={() => usarTest(test.perfil!.meta)}>Usar estos valores</button></p>}
      {!menor && <CalculadoraEnergia key={clienteId} onAplicar={kcal_obj => setForm({ ...form, kcal_obj })} />}
      <div className="fit-filters"><label>Desde<input type="date" required value={form.desde} onChange={e => setForm({ ...form, desde: e.target.value })} /></label><label>Hasta (opcional)<input type="date" min={form.desde} value={form.hasta} onChange={e => setForm({ ...form, hasta: e.target.value })} /></label></div>
      <fieldset><legend>{form.por_dia ? 'Objetivos de los días de descanso' : 'Objetivos diarios'} (opcional: sin números es una guía cualitativa)</legend><div className="fit-filters">
        {CAMPOS_OBJ.map(([k, l]) => <label key={k}>{l}<input inputMode="decimal" value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} /></label>)}</div>
        {!menor && tiene('objetivos_dia') && <label className="fit-toggle"><input type="checkbox" checked={form.por_dia} onChange={e => setForm({ ...form, por_dia: e.target.checked, entreno: e.target.checked && !form.entreno.kcal_obj ? sugerirEntreno(form) : form.entreno })} /> Objetivos distintos los días que entrena</label>}
        {form.por_dia && tiene('objetivos_dia') && <div className="fit-obj-entreno"><p className="fit-eyebrow">🏋️ Días con sesión en el calendario</p><div className="fit-filters">
          {CAMPOS_OBJ.map(([k, l]) => <label key={k}>{l}<input inputMode="decimal" value={form.entreno[k]} onChange={e => setForm({ ...form, entreno: { ...form.entreno, [k]: e.target.value } })} /></label>)}</div>
          <small className="fit-ayuda">Se aplican solos según el calendario: si ese día tiene una sesión (planificada o hecha), el cliente ve estos objetivos; si no, los de descanso.</small></div>}
      </fieldset>
      <label>Guía general<textarea maxLength={5000} value={form.guia} onChange={e => setForm({ ...form, guia: e.target.value })} placeholder="Hidratación, horarios, qué priorizar…" /></label>
      {form.comidas.map((c, i) => <fieldset key={i} className="fit-card fit-form"><legend>Comida {i + 1}</legend>
        <div className="fit-filters"><label>Momento<select value={c.momento} onChange={e => comida(i, { momento: e.target.value as Comida['momento'] })}>{MOMENTOS.map(m => <option key={m} value={m}>{ETIQUETA_MOMENTO[m]}</option>)}</select></label>
          <label>Título<input placeholder="Ej.: Desayuno" required maxLength={150} value={c.titulo} onChange={e => comida(i, { titulo: e.target.value })} /></label></div>
        <label>Descripción<textarea placeholder="Ej.: Tostadas integrales con palta y huevo" maxLength={2000} value={c.descripcion} onChange={e => comida(i, { descripcion: e.target.value })} /></label>
        <label>Porciones en medidas caseras<textarea maxLength={1000} value={c.porciones} onChange={e => comida(i, { porciones: e.target.value })} placeholder="1 plato mediano de arroz, 1 pechuga chica…" /></label>
        <label>Alternativas equivalentes indicadas por el profesional (una por línea, con porción)<textarea placeholder="Una opción por línea" value={c.alternativas.join('\n')} onChange={e => comida(i, { alternativas: e.target.value.split('\n').slice(0, 6) })} /></label>
        <fieldset><legend>Ingredientes para la lista de compras (por día)</legend>
          {(c.ingredientes || []).map((item, j) => <div className="fit-filters" key={j}>
            <label>Alimento<input placeholder="Ej.: Avena" required maxLength={150} value={item.nombre} onChange={e => comida(i, { ingredientes: c.ingredientes!.map((v, k) => k === j ? { ...v, nombre: e.target.value } : v) })} /></label>
            <label>Cantidad<input placeholder="Ej.: 50" type="number" required min={0.01} max={10000} step="any" value={item.cantidad || ''} onChange={e => comida(i, { ingredientes: c.ingredientes!.map((v, k) => k === j ? { ...v, cantidad: Number(e.target.value) } : v) })} /></label>
            <label>Unidad<select value={item.unidad} onChange={e => comida(i, { ingredientes: c.ingredientes!.map((v, k) => k === j ? { ...v, unidad: e.target.value } : v) })}><option value="g">g</option><option value="ml">ml</option><option value="unidad">unidad</option></select></label>
            <button type="button" onClick={() => comida(i, { ingredientes: c.ingredientes!.filter((_, k) => k !== j) })}>Quitar ingrediente</button>
          </div>)}<button type="button" disabled={(c.ingredientes?.length || 0) >= 40} onClick={() => comida(i, { ingredientes: [...(c.ingredientes || []), { nombre: '', cantidad: 0, unidad: 'g' }] })}>+ Ingrediente</button>
        </fieldset>
        <label>Foto del plato de referencia<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e => { const f = e.target.files?.[0]; if (f) try { comida(i, { foto_url: await achicarImagen(f, 900) }) } catch (err) { setError(mensajeError(err)) } }} /></label>
        {c.foto_url && <img className="fit-foto-plato" src={c.foto_url} alt={`Plato de referencia: ${c.titulo}`} />}
        <button type="button" onClick={() => setForm({ ...form, comidas: form.comidas.filter((_, j) => j !== i) })}>Quitar comida</button></fieldset>)}
      <button type="button" disabled={form.comidas.length >= 16} onClick={() => setForm({ ...form, comidas: [...form.comidas, { momento: 'almuerzo', titulo: '', descripcion: '', porciones: '', foto_url: '', alternativas: [] }] })}>+ Comida</button>
      <div className="fit-actions"><button className="fit-primary">Guardar plan</button><button type="button" onClick={() => setForm(null)}>Cancelar</button></div>
      <div className="fit-filters"><label>Guardar como plantilla<input value={nombrePlantilla} maxLength={150} onChange={e => setNombrePlantilla(e.target.value)} placeholder="Ej.: Definición 2000 kcal" /></label>
        <button type="button" disabled={!nombrePlantilla.trim()} onClick={async () => { try { await fitApi('nutricion/plantillas', 'POST', { nombre: nombrePlantilla, datos: datos(form) }); setNombrePlantilla(''); setAviso('Plantilla guardada.'); await cargarPlan() } catch (e) { setError(mensajeError(e)) } }}>Guardar plantilla</button></div>
    </form>}

    {!conContador ? <AvisoPremium titulo="Lo que come tu cliente, contra tu plan" rol={rol} /> : <section className="fit-card"><div className="fit-header"><h2>Semana: comida y entrenamiento</h2><div className="fit-actions"><button aria-label="Semana anterior" onClick={() => setSemana(addDays(semana, -7))}>←</button><strong>{corta(semana)}</strong><button aria-label="Semana siguiente" disabled={addDays(semana, 7) > todayLocal()} onClick={() => setSemana(addDays(semana, 7))}>→</button></div></div>
      <p className="fit-nota">Lo registrado por el cliente es una estimación. Los días sin registro no significan que no comió.</p>
      {!dias ? <p>Cargando…</p> : <div className="fit-scroll"><table className="fit-table"><thead><tr><th>Día</th><th>Entrenamiento</th><th>Volumen (kg)</th><th>Pasos</th><th>kcal</th><th>Prot. g</th><th>Carb. g</th><th>Grasas g</th>{tiene('score') && <th>Score</th>}</tr></thead><tbody>
        {dias.map(d => { const o = d.objetivo, celda = (v: number, obj: number | null) => { const p = d.registros ? pctObjetivo(v, obj) : null; return <td>{d.registros ? v : '—'}{p !== null && <small className={p < 80 ? 'fit-baja' : p > 115 ? 'fit-banda-alto' : 'fit-sube'}> ({p}%)</small>}</td> }
          return <tr key={d.fecha}><td>{corta(d.fecha)}</td><td>{d.entrenos.join(', ') || 'Descanso'}</td><td>{d.tonelaje ? `${formatoKg(d.tonelaje)} kg` : '—'}</td>
            <td>{d.pasos === null ? <small className="fit-nota" title="No los cargó: se usa su actividad habitual">—</small> : <>{d.pasos.toLocaleString('es-AR')}{d.objetivo?.extra_pasos ? <small className="fit-sube"> (+{d.objetivo.extra_pasos} kcal)</small> : null}</>}</td>
            {celda(d.kcal, o?.kcal_obj)}{celda(d.prot, o?.prot_g)}{celda(d.carb, o?.carb_g)}{celda(d.grasa, o?.grasa_g)}
            {tiene('score') && <td>{d.score === null ? '—' : <span className={`fit-score-chip ${d.score >= 85 ? 'fit-sube' : d.score >= 50 ? 'fit-banda-alto' : 'fit-baja'}`}>{d.score}</span>}</td>}</tr> })}</tbody></table></div>}
      {dias?.some(d => d.objetivo?.tipo && d.objetivo.tipo !== 'unico') && <p className="fit-nota">Los porcentajes usan el objetivo de entreno o de descanso según si ese día hubo sesión.</p>}
    </section>}
  </section>
}

/** El test de nutrición que hizo el cliente: sus respuestas y la franja calculada, para usar en el plan. */
function TestCliente({ perfil, planConKcal, onUsar, onHacer }: { perfil: { respuestas: TestNutri; meta: MetaNutri; updated_at?: string } | null; planConKcal: boolean; onUsar: (m: MetaNutri) => void; onHacer: () => void }) {
  if (!perfil) return <section className="fit-card"><div className="fit-header"><h2>Test de nutrición</h2><button type="button" onClick={onHacer}>Completarlo yo</button></div>
    <p className="fit-nota">Todavía no lo hizo. Le aparece solo la primera vez que entra a Nutrición: objetivo, peso, actividad, entrenamientos y cuántas comidas hace.</p></section>
  const r = perfil.respuestas
  const dato = (k: string, v: React.ReactNode) => <div><dt>{k}</dt><dd>{v}</dd></div>
  return <section className="fit-card"><div className="fit-header"><h2>Test de nutrición</h2><div className="fit-actions">
    <button type="button" className="fit-primary" onClick={() => onUsar(perfil.meta)}>{planConKcal ? 'Pasar al plan' : 'Usar en el plan'}</button><button type="button" onClick={onHacer}>Editar</button></div></div>
    {perfil.updated_at && <p className="fit-nota">Respondido el {new Date(perfil.updated_at).toLocaleDateString('es-AR')}.{planConKcal ? ' Tu plan tiene calorías propias: el cliente ve las tuyas.' : ' Como tu plan no fija calorías, el cliente usa esta franja.'}</p>}
    <dl className="fit-tn-respuestas">
      {dato('Objetivo', ETIQUETA_OBJETIVO[r.objetivo])}
      {dato('Cuerpo', `${r.sexo === 'masculino' ? 'Hombre' : 'Mujer'} · ${r.edad} años · ${r.altura} cm · ${String(r.peso).replace('.', ',')} kg${r.grasa_pct ? ` · ${r.grasa_pct}% grasa` : ''}`)}
      {r.peso_objetivo && dato('Meta', `${String(r.peso_objetivo).replace('.', ',')} kg · ritmo ${r.ritmo === 'rapido' ? 'rápido' : r.ritmo}`)}
      {dato('Día a día', ETIQUETA_TRABAJO[r.trabajo][0])}
      {dato('Entrena', r.entrenos_semana ? `${r.entrenos_semana}×/sem · ${r.minutos_entreno}′ · ${r.intensidad}` : 'No entrena')}
      {dato('Comidas', `${r.comidas} + ${r.snacks} snack${r.snacks === 1 ? '' : 's'}`)}
      {dato('Alimentación', [ETIQUETA_DIETA[r.dieta], ...r.restricciones.map(x => ETIQUETA_RESTRICCION[x])].join(' · '))}
    </dl>
    <Resultado meta={perfil.meta} t={r} hoy={todayLocal()} />
  </section>
}
