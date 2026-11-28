'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { todayLocal, addDays, parseLocalDate } from '@/lib/localDate'
import { ETIQUETA_MOMENTO, macrosDe, totales, scoreNutricional, type ItemNutri, type Alimento, type Objetivos } from '@/lib/fitness/nutricion'
import { momentosDelDia, conRegistrados, repartoComidas, conPasos, PASOS_BASE, type TestNutri, type MetaNutri } from '@/lib/fitness/metaNutri'
import { lunesDe } from '@/lib/fitness/sesiones'
import { usePlanFit, AvisoPremium } from './planFit'
import { fitApi, mensajeError } from './api'
import EscanerBarras from './EscanerBarras'
import { achicarImagen } from '@/lib/imagen'
import ComprasPanel from './ComprasPanel'
import TestNutricion, { Resultado, type Sugeridos } from './TestNutricion'

type Momento = Parameters<typeof repartoComidas>[0][number]
type Objetivo = Objetivos & { tipo: 'entreno' | 'descanso' | 'unico' | 'test'; kcal_min?: number; kcal_max?: number }
type Perfil = { respuestas: TestNutri; meta: MetaNutri; updated_at?: string }
type Registro = { id: number; fecha: string; momento: Momento; origen: string; foto_url: string; items: ItemNutri[] }
type Modo = 'buscar' | 'escanear' | 'manual' | 'foto' | 'texto'
const LETRAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const miles = (v: number) => Math.round(v).toLocaleString('es-AR')
const OMITIDO = 'fit-test-nutri-omitido'
/** El macro que más calorías aporta tiñe el ícono del alimento, como en las apps de conteo. */
const macroDominante = (i: Pick<ItemNutri, 'prot' | 'carb' | 'grasa'>) => ([['prot', i.prot * 4], ['carb', i.carb * 4], ['grasa', i.grasa * 9]] as const).reduce((a, b) => b[1] > a[1] ? b : a)[0]

// Diario de comidas estilo Fitia: la semana arriba, las barras de macros y cada comida con lo que
// se cargó. El objetivo sale del plan del profe o, si no puso calorías, del test de nutrición.
export default function NutricionCliente() {
  const hoy = todayLocal()
  const [fecha, setFecha] = useState(hoy)
  const lunes = lunesDe(fecha)
  const [plan, setPlan] = useState<any>(undefined)
  const [objetivo, setObjetivo] = useState<Objetivo | null>(null)
  const { tiene, rol } = usePlanFit()
  const conContador = tiene('contador')
  const [menor, setMenor] = useState(false)
  const [pasos, setPasos] = useState<Record<string, number>>({})
  const [semana, setSemana] = useState<{ registros: Registro[]; frecuentes?: Record<string, (ItemNutri & { veces: number })[]> } | null>(null)
  const [perfil, setPerfil] = useState<{ perfil: Perfil | null; sugeridos: Sugeridos; menor: boolean } | null>(null)
  const [test, setTest] = useState<'auto' | 'rehacer' | 'ver' | null>(null)
  const [agregando, setAgregando] = useState<{ momento: Momento; modo: Modo; texto?: string } | null>(null)
  const [ia, setIa] = useState<Ia>(null)
  const [aviso, setAviso] = useState('')
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    // Sin el contador (plan Básico con la división activa) no se piden los registros.
    const [p, r] = await Promise.all([fitApi(`nutricion/plan?hoy=${fecha}`), conContador ? fitApi(`nutricion/registros?desde=${lunes}&hasta=${addDays(lunes, 6)}&frecuentes=1`) : null])
    setPlan(p.plan); setObjetivo(p.objetivo_dia ?? null); setMenor(p.menor); setSemana(r)
    // Los pasos son un extra: si fallan (o falta la migración) el diario sigue con la actividad habitual.
    if (conContador) setPasos((await fitApi(`nutricion/pasos?desde=${lunes}&hasta=${addDays(lunes, 6)}`).catch(() => ({ pasos: {} }))).pasos)
  }, [fecha, lunes, conContador])
  useEffect(() => { cargar().catch(e => { setError(mensajeError(e)); setPlan(null) }) }, [cargar])
  useEffect(() => { fitApi('nutricion/foto').then(setIa).catch(e => setIa({ habilitada: false, restantes: 0, motivo: mensajeError(e) })) }, [])
  // El test aparece solo la primera vez que entra a Nutrición (adultos). Si lo saltea, no insiste en esta sesión.
  useEffect(() => {
    fitApi(`nutricion/perfil?hoy=${hoy}`).then(d => {
      setPerfil(d)
      let omitido = false
      try { omitido = sessionStorage.getItem(OMITIDO) === '1' } catch { /* sin storage: se ofrece igual */ }
      if (!d.menor && !d.perfil && !omitido) setTest('auto')
    }).catch(() => setPerfil({ perfil: null, sugeridos: {}, menor: false }))
  }, [hoy])
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(''), 2500); return () => clearTimeout(t) }, [aviso])

  const delDia = (semana?.registros || []).filter(r => r.fecha === fecha)
  async function guardarItems(momento: Momento, items: ItemNutri[], origen: 'manual' | 'barras' | 'foto' = 'manual', foto_url = '') {
    if (!items.length) return
    setError('')
    try {
      await fitApi('nutricion/registros', 'POST', { fecha, momento, origen, foto_url, items })
      setAgregando(null); setAviso(`Agregado a ${ETIQUETA_MOMENTO[momento]}`); await cargar()
    } catch (e) { setError(mensajeError(e)) }
  }
  async function quitarItem(r: Registro, k: number) {
    setError('')
    try {
      if (r.items.length === 1) await fitApi(`nutricion/registros?id=${r.id}`, 'DELETE')
      else await fitApi('nutricion/registros', 'PATCH', { id: r.id, items: r.items.filter((_, j) => j !== k) })
      await cargar()
    } catch (e) { setError(mensajeError(e)) }
  }
  async function copiarDeAyer(momento: Momento) {
    setError('')
    try {
      const ayer = addDays(fecha, -1)
      const d = await fitApi(`nutricion/registros?desde=${ayer}&hasta=${ayer}`)
      const items = (d.registros as Registro[]).filter(r => r.momento === momento).flatMap(r => r.items)
      if (!items.length) { setAviso(`Ayer no cargaste ${ETIQUETA_MOMENTO[momento].toLowerCase()}`); return }
      await guardarItems(momento, items)
    } catch (e) { setError(mensajeError(e)) }
  }
  async function vaciar(momento: Momento) {
    setError('')
    try { for (const r of delDia.filter(r => r.momento === momento)) await fitApi(`nutricion/registros?id=${r.id}`, 'DELETE'); await cargar() } catch (e) { setError(mensajeError(e)) }
  }

  if (test && perfil) return <section className="fit-nutri">
    {test === 'ver' && perfil.perfil ? <section className="fit-card fit-tn"><div className="fit-tn-top"><button type="button" className="fit-tn-atras" aria-label="Volver" onClick={() => setTest(null)}>←</button></div>
      <Resultado meta={perfil.perfil.meta} t={perfil.perfil.respuestas} hoy={hoy} onRevisar={() => setTest('rehacer')} /></section>
      : <TestNutricion hoy={hoy} inicial={perfil.perfil?.respuestas} sugeridos={perfil.sugeridos}
        onListo={p => { setPerfil({ ...perfil, perfil: p }); setTest(null); setAviso('¡Listo! Ya tenés tu objetivo'); cargar().catch(e => setError(mensajeError(e))) }}
        onCerrar={() => { if (test === 'auto') try { sessionStorage.setItem(OMITIDO, '1') } catch { /* nada */ } setTest(null) }} />}
  </section>
  if (plan === undefined && !error) return <p>Cargando nutrición…</p>

  const t = totales(delDia.flatMap(r => r.items))
  const r = perfil?.perfil?.respuestas
  // Pasos cargados por encima de su actividad habitual suben el objetivo del test; sin cargar, queda igual.
  const delDiaCon = (d: string) => objetivo?.kcal_obj ? conPasos(objetivo, pasos[d], r) : null
  const o = delDiaCon(fecha)
  const franja = o ? [o.kcal_min ?? Math.round(o.kcal_obj! * 0.95 / 10) * 10, o.kcal_max ?? Math.round(o.kcal_obj! * 1.05 / 10) * 10] as const : null
  const puntaje = !menor && tiene('score') && o ? scoreNutricional(t, o, delDia.length > 0) : null
  const momentos = conRegistrados(r ? momentosDelDia(r.comidas, r.snacks) : momentosDelDia(4, 0), delDia.map(x => x.momento))
  const reparto: Record<string, number> = o ? repartoComidas(momentos, o.kcal_obj!) : {}
  const sinTest = !!perfil && !perfil.menor && !perfil.perfil

  return <section className="fit-nutri fit-diario">
    {error && <p role="alert" className="fit-error">{error}</p>}
    {aviso && <p role="status" className="fit-diario-toast">{aviso}</p>}

    <nav className="fit-semana" aria-label="Días de la semana">
      <button type="button" className="fit-semana-flecha" aria-label="Semana anterior" onClick={() => setFecha(addDays(lunes, -7))}>‹</button>
      {LETRAS.map((l, i) => {
        const d = addDays(lunes, i), regs = (semana?.registros || []).filter(x => x.fecha === d)
        const kcal = totales(regs.flatMap(x => x.items)).kcal, hay = regs.length > 0
        const od = delDiaCon(d), fd = od && [od.kcal_min ?? od.kcal_obj! * 0.95, od.kcal_max ?? od.kcal_obj! * 1.05]
        const pct = menor || !od ? (hay ? 1 : 0) : Math.min(1, kcal / od.kcal_obj!)
        const estado = !hay ? '' : menor || !fd ? 'ok' : kcal > fd[1] ? 'pasado' : kcal >= fd[0] ? 'ok': 'parcial'
        const R = 17, largo = 2 * Math.PI * R
        return <button type="button" key={d} disabled={d > hoy} aria-current={d === fecha ? 'date' : undefined} className={`fit-semana-dia${d === hoy ? ' fit-semana-hoy' : ''}`}
          aria-label={`${parseLocalDate(d).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' })}${hay && !menor ? `: ${kcal} kcal` : ''}`} onClick={() => setFecha(d)}>
          <span className="fit-semana-letra">{l}</span>
          <svg viewBox="0 0 40 40" aria-hidden><circle cx="20" cy="20" r={R} className="fit-semana-fondo" />
            {pct > 0 && <circle cx="20" cy="20" r={R} className={`fit-semana-anillo fit-semana-${estado}`} strokeDasharray={largo} strokeDashoffset={largo * (1 - pct)} />}
            <text x="20" y="24.5">{Number(d.slice(8))}</text></svg>
        </button>
      })}
      <button type="button" className="fit-semana-flecha" aria-label="Semana siguiente" disabled={addDays(lunes, 7) > hoy} onClick={() => setFecha(addDays(lunes, 7))}>›</button>
    </nav>

    {sinTest && <button type="button" className="fit-card fit-diario-cta" onClick={() => setTest('rehacer')}><span aria-hidden>🎯</span><span><strong>Calculá tu objetivo de calorías</strong><small>Un test de 1 minuto: peso, edad, actividad y comidas.</small></span><b aria-hidden>›</b></button>}

    {!menor && o && conContador && <div className="fit-diario-macros">
      {([['kcal', 'kcal', t.kcal, o.kcal_obj, ''], ['prot', 'Proteínas', t.prot, o.prot_g, ' g'], ['carb', 'Carbs', t.carb, o.carb_g, ' g'], ['grasa', 'Grasas', t.grasa, o.grasa_g, ' g']] as const).map(([k, nombre, v, obj, u]) => {
        const pct = obj ? Math.round(v / obj * 100) : null
        return <div key={k} className={`fit-m-${k}${pct !== null && pct > 105 ? ' fit-diario-pasado' : ''}`}><span>{nombre}</span><strong>{miles(v)}{obj ? <small> / {miles(obj)}{u}</small> : u}</strong>
          {pct !== null && <div className="fit-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${nombre}: ${pct}% del objetivo`}><span style={{ width: `${Math.min(100, pct)}%` }} /></div>}</div>
      })}
    </div>}
    {!menor && o && franja && <p className="fit-diario-franja">
      {o.tipo === 'entreno' ? '🏋️ Día de entrenamiento · ' : o.tipo === 'descanso' ? '🛋️ Día de descanso · ' : ''}Franja {miles(franja[0])}–{miles(franja[1])} kcal
      {o.tipo === 'test' ? <> · según tu test · <button type="button" className="fit-tn-link" onClick={() => setTest('ver')}>Ver</button> · <button type="button" className="fit-tn-link" onClick={() => setTest('rehacer')}>Rehacer</button></> : ' · plan de tu profe'}
      {conContador && delDia.length > 0 && <b className={t.kcal > franja[1] ? 'fit-diario-alerta' : t.kcal >= franja[0] ? 'fit-diario-ok' : ''}>{t.kcal > franja[1] ? ` · +${miles(t.kcal - franja[1])} sobre la franja` : t.kcal >= franja[0] ? ' · ✓ dentro de la franja' : ` · faltan ${miles(franja[0] - t.kcal)}`}</b>}</p>}
    {!menor && perfil?.perfil && o && o.tipo !== 'test' && <p className="fit-nota">Tu test calculó {miles(perfil.perfil.meta.kcal_min)}–{miles(perfil.perfil.meta.kcal_max)} kcal; manda el plan de tu profe. <button type="button" className="fit-tn-link" onClick={() => setTest('ver')}>Ver test</button></p>}

    {conContador && <Pasos fecha={fecha} pasos={pasos[fecha]} extra={o?.extra_pasos ?? 0} menor={menor} base={r ? PASOS_BASE[r.trabajo] : null} sumaKcal={o?.tipo === 'test'}
      onGuardar={async v => {
        setError('')
        try {
          if (v === null) await fitApi(`nutricion/pasos?fecha=${fecha}`, 'DELETE'); else await fitApi('nutricion/pasos', 'PUT', { fecha, pasos: v })
          setPasos(p => { const n = { ...p }; if (v === null) delete n[fecha]; else n[fecha] = v; return n })
        } catch (e) { setError(mensajeError(e)) }
      }} />}

    {!conContador ? <AvisoPremium titulo="Contador de calorías y registro de comidas" rol={rol} /> : <>
      {momentos.map(m => <Comida key={m} momento={m} registros={delDia.filter(x => x.momento === m)} menor={menor} objetivo={reparto[m]}
        frecuentes={semana?.frecuentes?.[m] || []} delPlan={(plan?.comidas || []).filter((c: any) => c.momento === m)}
        agregando={agregando?.momento === m ? agregando : null} ia={ia} tiene={tiene} fecha={fecha}
        onModo={modo => setAgregando(modo ? { momento: m, modo } : null)}
        onPedirTexto={texto => setAgregando({ momento: m, modo: 'texto', texto })}
        onGuardar={(items, origen, foto) => guardarItems(m, items, origen, foto)} onQuitar={quitarItem}
        onCopiarAyer={() => copiarDeAyer(m)} onVaciar={() => vaciar(m)}
        onRestantesFoto={x => setIa(v => v && { ...v, restantes: x })} onRestantesTexto={x => setIa(v => v && v.texto ? { ...v, texto: { ...v.texto, restantes: x } } : v)} />)}
      <p className="fit-nota fit-diario-nota">Los valores son una estimación a partir de porciones caseras, no una medición.</p>
      {puntaje && <ScoreDia puntaje={puntaje} />}
    </>}

    {plan && <section className="fit-card"><h2>Plan de tu profe</h2>
      {plan.guia && <p className="fit-prewrap">{plan.guia}</p>}
      <div className="fit-comidas">{plan.comidas.map((c: any, i: number) => <article key={i} className="fit-comida">
        {c.foto_url && <img src={c.foto_url} alt={`Plato de referencia: ${c.titulo}`} />}
        <div><p className="fit-eyebrow">{ETIQUETA_MOMENTO[c.momento as Momento]}</p><h3>{c.titulo}</h3>{c.descripcion && <p>{c.descripcion}</p>}
          {c.porciones && <p className="fit-prewrap"><strong>Porciones:</strong> {c.porciones}</p>}
          {!!c.alternativas.length && <details><summary>Alternativas</summary><ul>{c.alternativas.map((a: string) => <li key={a}>{a}</li>)}</ul></details>}</div>
      </article>)}</div></section>}
    {plan && <ComprasPanel />}
  </section>
}

type Ia = { habilitada: boolean; restantes: number; motivo?: string; texto?: { habilitada: boolean; restantes: number } } | null
/** Una comida del diario: resumen de macros, lo cargado, sugerencias y el "+" para sumar. */
function Comida({ momento, registros, menor, objetivo, frecuentes, delPlan, agregando, ia, tiene, fecha, onModo, onPedirTexto, onGuardar, onQuitar, onCopiarAyer, onVaciar, onRestantesFoto, onRestantesTexto }: {
  momento: Momento; registros: Registro[]; menor: boolean; objetivo?: number; frecuentes: (ItemNutri & { veces: number })[]; delPlan: any[]
  agregando: { modo: Modo; texto?: string } | null; ia: Ia; tiene: ReturnType<typeof usePlanFit>['tiene']; fecha: string
  onModo: (m: Modo | null) => void; onPedirTexto: (t: string) => void; onGuardar: (items: ItemNutri[], origen?: 'manual' | 'barras' | 'foto', foto?: string) => void
  onQuitar: (r: Registro, k: number) => void; onCopiarAyer: () => void; onVaciar: () => void; onRestantesFoto: (r: number) => void; onRestantesTexto: (r: number) => void
}) {
  const [sugerencias, setSugerencias] = useState(false)
  const [confirmarVaciar, setConfirmarVaciar] = useState(false)
  const menu = useRef<HTMLDetailsElement>(null)
  const items = registros.flatMap(r => r.items.map((i, k) => ({ i, k, r })))
  const t = totales(items.map(x => x.i))
  const clave = (i: ItemNutri) => i.alimento_id ? `id:${i.alimento_id}` : i.nombre.trim().toLowerCase()
  const cargados = new Set(items.map(x => clave(x.i)))
  const sug = frecuentes.filter(f => !cargados.has(clave(f)))
  const conFoto = tiene('ia_fotos') && !!ia?.habilitada && !!ia.restantes
  const conTexto = tiene('ia_texto') && !!ia?.texto?.habilitada
  const nombre = ETIQUETA_MOMENTO[momento]
  const cerrarMenu = () => { if (menu.current) menu.current.open = false }
  return <section className="fit-comida-dia" aria-label={nombre}>
    <header>
      <h2>{nombre}</h2>
      {tiene('ia_fotos') && <button type="button" className="fit-comida-foto" aria-label={`Escanear ${nombre.toLowerCase()} con una foto`} disabled={!conFoto} title={!conFoto ? ia?.motivo || 'Sin análisis disponibles hoy' : undefined} onClick={() => onModo('foto')}>📷</button>}
      <details className="fit-comida-menu" ref={menu}><summary aria-label={`Opciones de ${nombre.toLowerCase()}`}>•••</summary>
        <div role="menu">
          <button type="button" role="menuitem" onClick={() => { cerrarMenu(); onCopiarAyer() }}>Copiar de ayer</button>
          {conTexto && <button type="button" role="menuitem" onClick={() => { cerrarMenu(); onModo('texto') }}>Escribir o dictar</button>}
          <button type="button" role="menuitem" onClick={() => { cerrarMenu(); onModo('escanear') }}>Código de barras</button>
          {!!items.length && (confirmarVaciar ? <button type="button" role="menuitem" className="fit-comida-peligro" onClick={() => { cerrarMenu(); setConfirmarVaciar(false); onVaciar() }}>¿Seguro? Vaciar</button>
            : <button type="button" role="menuitem" onClick={() => setConfirmarVaciar(true)}>Vaciar comida</button>)}
        </div></details>
    </header>
    {!menor && <p className="fit-comida-resumen">{t.kcal} kcal{objetivo ? <small> / ~{objetivo}</small> : ''} <span>|</span> {Math.round(t.prot)} P <span>|</span> {Math.round(t.carb)} C <span>|</span> {Math.round(t.grasa)} G</p>}

    {(sug.length > 0 || delPlan.length > 0) && (sugerencias
      ? <div className="fit-comida-sug">
        <div className="fit-comida-sug-top"><span>✨ Sugerencias</span><button type="button" aria-label="Cerrar sugerencias" onClick={() => setSugerencias(false)}>×</button></div>
        {delPlan.map((c, i) => <button type="button" key={`p${i}`} className="fit-comida-sug-item" disabled={!conTexto} onClick={() => onPedirTexto(`${c.titulo}${c.descripcion ? `: ${c.descripcion}` : ''}${c.porciones ? `. ${c.porciones}` : ''}`)}>
          <span className="fit-comida-ico fit-comida-ico-plan" aria-hidden>📋</span><span><strong>{c.titulo}</strong><small>Del plan de tu profe{conTexto ? ' · tocá para cargarlo' : ''}</small></span></button>)}
        {sug.map(f => <button type="button" key={clave(f)} className="fit-comida-sug-item" onClick={() => onGuardar([{ alimento_id: f.alimento_id, nombre: f.nombre, gramos: f.gramos, kcal: f.kcal, prot: f.prot, carb: f.carb, grasa: f.grasa }])}>
          <span className={`fit-comida-ico fit-m-${macroDominante(f)}`} aria-hidden /><span><strong>{f.nombre}</strong><small>{f.gramos} g{!menor && ` · ${f.kcal} kcal`} · {f.veces > 1 ? `lo comiste ${f.veces} veces` : 'lo comiste antes'}</small></span><b aria-hidden>+</b></button>)}
      </div>
      : <button type="button" className="fit-comida-ver-sug" onClick={() => setSugerencias(true)}>✨ Ver sugerencias</button>)}

    {!!items.length && <ul className="fit-comida-items">{items.map(({ i, k, r }) => <li key={`${r.id}-${k}`}>
      <span className={`fit-comida-ico fit-m-${macroDominante(i)}`} aria-hidden>{r.origen === 'foto' ? '📷' : ''}</span>
      <span className="fit-comida-nombre">{i.nombre}</span>
      <span className="fit-comida-cant">{i.gramos} g{!menor && <b>{i.kcal} kcal</b>}</span>
      <button type="button" className="fit-comida-quitar" aria-label={`Quitar ${i.nombre}`} onClick={() => onQuitar(r, k)}>×</button>
    </li>)}</ul>}

    {!agregando ? <button type="button" className="fit-comida-mas" aria-label={`Agregar a ${nombre.toLowerCase()}`} onClick={() => onModo('buscar')}>+</button>
      : <div className="fit-comida-panel">
        <div className="fit-comida-tabs" role="tablist">{([['buscar', '🔎 Buscar'], ['foto', '📷 Foto'], ['texto', '🎙️ Contar'], ['escanear', '▥ Código'], ['manual', '✏️ A mano']] as const)
          .filter(([k]) => (k !== 'foto' || tiene('ia_fotos')) && (k !== 'texto' || conTexto))
          .map(([k, l]) => <button type="button" role="tab" key={k} aria-selected={agregando.modo === k} disabled={k === 'foto' && !conFoto} onClick={() => onModo(k)}>{l}</button>)}
          <button type="button" className="fit-comida-tabs-cerrar" aria-label="Cerrar" onClick={() => onModo(null)}>×</button></div>
        {agregando.modo === 'foto' && !conFoto && <p className="fit-nota">{ia?.motivo || 'Alcanzaste el límite de fotos por hoy.'}</p>}
        {agregando.modo === 'buscar' && <Buscar menor={menor} onItem={i => onGuardar([i])} onCerrar={() => onModo(null)} />}
        {agregando.modo === 'escanear' && <Escanear menor={menor} onItem={i => onGuardar([i], 'barras')} onCerrar={() => onModo(null)} />}
        {agregando.modo === 'manual' && <Manual menor={menor} onItem={i => onGuardar([i])} onCerrar={() => onModo(null)} />}
        {agregando.modo === 'foto' && conFoto && <FotoPlato fecha={fecha} menor={menor} onRestantes={onRestantesFoto} onItems={(its, foto) => onGuardar(its, 'foto', foto)} onCerrar={() => onModo(null)} />}
        {agregando.modo === 'texto' && <RegistroTexto key={agregando.texto} inicial={agregando.texto} menor={menor} restantes={ia?.texto?.restantes ?? 0} onRestantes={onRestantesTexto} onItems={its => onGuardar(its)} onCerrar={() => onModo(null)} />}
      </div>}
  </section>
}

// Score del día contra el plan del profe: un número que motiva y qué falta para cumplirlo.
function ScoreDia({ puntaje }: { puntaje: { score: number; nivel: string; tips: { tipo: 'ok' | 'alerta' | 'info'; texto: string }[] } }) {
  const r = 42, largo = 2 * Math.PI * r
  const color = puntaje.score >= 85 ? '#22c55e' : puntaje.score >= 70 ? '#84cc16' : puntaje.score >= 50 ? '#f59e0b' : '#ef4444'
  return <section className="fit-card fit-score" aria-label={`Score nutricional: ${puntaje.score} de 100, ${puntaje.nivel}`}>
    <svg viewBox="0 0 100 100" className="fit-score-anillo" aria-hidden>
      <circle cx="50" cy="50" r={r} className="fit-score-fondo" />
      <circle cx="50" cy="50" r={r} stroke={color} strokeDasharray={largo} strokeDashoffset={largo * (1 - puntaje.score / 100)} className="fit-score-valor" />
      <text x="50" y="52" className="fit-score-numero">{puntaje.score}</text><text x="50" y="68" className="fit-score-nivel">{puntaje.nivel}</text>
    </svg>
    <div><h3>Score nutricional</h3><p className="fit-nota">Qué tan cerca estás hoy del plan de tu profe. Se actualiza con cada registro.</p>
      <ul className="fit-tips">{puntaje.tips.map(t => <li key={t.texto} className={`fit-tip fit-tip-${t.tipo}`}><span aria-hidden>{t.tipo === 'ok' ? '✅' : t.tipo === 'alerta' ? '⚠️' : '💡'}</span>{t.texto}</li>)}</ul></div>
  </section>
}

// Registrar escribiendo o dictando: el cliente cuenta qué comió y la IA arma la lista para revisar.
// El dictado usa el reconocimiento de voz del navegador (sin costo); si no hay, queda solo el texto.
function RegistroTexto({ inicial = '', menor, restantes, onItems, onRestantes, onCerrar }: { inicial?: string; menor: boolean; restantes: number; onItems: (i: ItemNutri[]) => void; onRestantes: (r: number) => void; onCerrar: () => void }) {
  const [texto, setTexto] = useState(inicial.slice(0, 600))
  const [estado, setEstado] = useState('')
  const [analizando, setAnalizando] = useState(false)
  const [escuchando, setEscuchando] = useState(false)
  const [propuesta, setPropuesta] = useState<Propuesta[] | null>(null)
  const [Voz, setVoz] = useState<any>(null)
  const reconocimiento = useRef<any>(null)
  useEffect(() => { setVoz(() => (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null); return () => reconocimiento.current?.abort?.() }, [])
  function dictar() {
    if (escuchando) { reconocimiento.current?.stop(); return }
    const r = new Voz(); reconocimiento.current = r
    r.lang = 'es-AR'; r.interimResults = true; r.continuous = false
    const previo = texto.trim() ? `${texto.trim()} ` : ''
    r.onresult = (e: any) => setTexto((previo + Array.from(e.results).map((x: any) => x[0].transcript).join(' ')).slice(0, 600))
    r.onerror = (e: any) => setEstado(e.error === 'not-allowed' ? 'Permití el micrófono para dictar, o escribilo.' : e.error === 'no-speech' ? 'No te escuchamos. Probá de nuevo.' : 'No se pudo usar el micrófono. Escribilo.')
    r.onend = () => setEscuchando(false)
    setEstado(''); setEscuchando(true)
    try { r.start() } catch { setEscuchando(false) }
  }
  async function analizar() {
    if (analizando || texto.trim().length < 3) return
    reconocimiento.current?.stop()
    setAnalizando(true); setEstado('Armando tu comida…'); setPropuesta(null)
    try {
      const d = await fitApi('nutricion/texto', 'POST', { texto })
      onRestantes(d.restantes)
      if (d.vacia) { setEstado('No encontramos alimentos en lo que contaste. Probá decirlo de otra forma.'); return }
      setPropuesta(d.items.map((x: any) => ({ detectado: x.detectado, gramos: x.gramos, alimento: x.alimento, fuente: x.fuente }))); setEstado('')
    } catch (e) { setEstado(mensajeError(e)) } finally { setAnalizando(false) }
  }
  if (propuesta) return <div className="fit-card fit-form"><h3>Revisá tu comida</h3><p className="fit-nota fit-texto-citado">“{texto}”</p>
    <RevisarPropuesta inicial={propuesta} menor={menor} onItems={onItems} onVolver={() => setPropuesta(null)} /></div>
  return <div className="fit-card fit-form fit-texto-ia">
    <h3>Contá qué comiste</h3>
    <p className="fit-nota">Escribilo o dictalo como se lo dirías a alguien. La IA calcula porciones y macros, y vos revisás antes de guardar. {restantes ? `Te quedan ${restantes} hoy.` : 'Llegaste al tope de hoy.'}</p>
    <div className="fit-texto-ia-caja">
      <textarea autoFocus maxLength={600} rows={3} value={texto} disabled={analizando} placeholder="Ej.: dos huevos revueltos, una tostada con palta y un café con leche" onChange={e => setTexto(e.target.value)} />
      {Voz && <button type="button" className={`fit-mic${escuchando ? ' fit-mic-activo' : ''}`} aria-pressed={escuchando} aria-label={escuchando ? 'Dejar de escuchar' : 'Dictar'} disabled={analizando} onClick={dictar}>🎙️</button>}
    </div>
    {escuchando && <p role="status" className="fit-escuchando">Escuchando… hablá y tocá el micrófono para terminar.</p>}
    {estado && <p role="status">{estado}</p>}
    <div className="fit-actions"><button className="fit-primary" disabled={analizando || texto.trim().length < 3 || !restantes} onClick={analizar}>{analizando ? 'Calculando…' : 'Calcular con IA'}</button><button type="button" onClick={onCerrar}>Volver</button></div>
  </div>
}

// La IA propone y el cliente corrige: nada entra al registro sin que lo revise y lo confirme.
// La comparten la foto y el texto.
function RevisarPropuesta({ inicial, menor, onItems, onVolver }: { inicial: Propuesta[]; menor: boolean; onItems: (i: ItemNutri[]) => void; onVolver: () => void }) {
  const [propuesta, setPropuesta] = useState(inicial)
  const [revisado, setRevisado] = useState(false)
  const [reemplazo, setReemplazo] = useState<number | null>(null)
  const cambiar = (i: number, c: Partial<Propuesta>) => { setRevisado(false); setPropuesta(p => p.map((x, j) => j === i ? { ...x, ...c } : x)) }
  if (reemplazo !== null) return <Buscar menor={menor} onItem={it => { cambiar(reemplazo, { alimento: { id: it.alimento_id ?? undefined, nombre: it.nombre, kcal: it.kcal / it.gramos * 100, prot: it.prot / it.gramos * 100, carb: it.carb / it.gramos * 100, grasa: it.grasa / it.gramos * 100 }, gramos: it.gramos, fuente: 'base' }); setReemplazo(null) }} onCerrar={() => setReemplazo(null)} />
  const validos = propuesta.filter(p => !p.quitar)
  const completos = validos.length > 0 && validos.every(p => p.alimento && Number.isFinite(p.gramos) && p.gramos >= 1 && p.gramos <= 5000)
  return <>
    <p className="fit-aviso">Esto es una estimación de la IA. Revisá cada alimento y los gramos antes de guardar.</p>
    {propuesta.map((p, i) => <div key={i} className={`fit-propuesta ${p.quitar ? 'fit-quitado' : ''}`}>
      <div><strong>{p.alimento?.nombre || p.detectado}</strong>{p.fuente === 'ia' && <small> · composición estimada por IA</small>}{!p.alimento && <small> · sin composición disponible, elegí un alimento o quitalo</small>}</div>
      <label>Gramos<input inputMode="numeric" value={p.gramos || ''} disabled={p.quitar} onChange={e => cambiar(i, { gramos: Math.round(Number(e.target.value)) || 0 })} /></label>
      <div className="fit-actions"><button type="button" onClick={() => setReemplazo(i)}>Cambiar</button><button type="button" onClick={() => cambiar(i, { quitar: !p.quitar })}>{p.quitar ? 'Volver a sumar' : 'Quitar'}</button></div>
      {!menor && p.alimento && !p.quitar && p.gramos > 0 && <ResumenMacros items={[macrosDe(p.alimento, p.gramos)]} />}
    </div>)}
    {!menor && completos && <ResumenMacros items={validos.map(p => macrosDe(p.alimento!, p.gramos))} />}
    {completos && <PlatoTorta menor={menor} items={propuesta.flatMap((p, i) => p.quitar || !p.alimento ? [] : [{ color: i, nombre: p.alimento.nombre, gramos: p.gramos, kcal: macrosDe(p.alimento, p.gramos).kcal }])} />}
    {!completos && <p role="status">Revisá los alimentos pendientes y las cantidades (entre 1 y 5000 g).</p>}
    <label className="fit-toggle"><input type="checkbox" checked={revisado} onChange={e => setRevisado(e.target.checked)} /> Revisé los alimentos y las cantidades</label>
    <div className="fit-actions"><button className="fit-primary" disabled={!revisado || !completos} onClick={() => onItems(validos.map(p => ({ alimento_id: p.alimento!.id ?? null, nombre: p.alimento!.nombre, gramos: p.gramos, ...(menor ? { kcal: 0, prot: 0, carb: 0, grasa: 0 } : macrosDe(p.alimento!, p.gramos)) })))}>Agregar al registro</button>
      <button type="button" onClick={onVolver}>Volver</button></div>
  </>
}

// Elegir cuánto: porción casera × cantidad, o gramos. La app multiplica; el cliente siempre ve y corrige.
function Porcion({ alimento, menor, onItem, onCerrar }: { alimento: Alimento; menor: boolean; onItem: (i: ItemNutri) => void; onCerrar: () => void }) {
  const opciones = [...(alimento.porciones || []), { descripcion: '100 g', gramos: 100 }]
  const [porcion, setPorcion] = useState(0)
  const [cantidad, setCantidad] = useState('1')
  const [gramosLibres, setGramosLibres] = useState('')
  const gramos = porcion === -1 ? Number(gramosLibres) : opciones[porcion].gramos * Number(cantidad.replace(',', '.'))
  const valido = gramos >= 1 && gramos <= 5000
  const m = valido ? macrosDe(alimento, gramos) : null
  return <div className="fit-card fit-form fit-porcion"><h3>{alimento.nombre}{alimento.marca && <small> · {alimento.marca}</small>}</h3>
    <div className="fit-filters"><label>Porción<select value={porcion} onChange={e => setPorcion(Number(e.target.value))}>{opciones.map((p, i) => <option key={i} value={i}>{p.descripcion} ({p.gramos} g)</option>)}<option value={-1}>Otra cantidad en gramos</option></select></label>
      {porcion === -1 ? <label>Gramos<input inputMode="decimal" value={gramosLibres} onChange={e => setGramosLibres(e.target.value)} /></label>
        : <label>Cantidad<input inputMode="decimal" value={cantidad} onChange={e => setCantidad(e.target.value)} /></label>}</div>
    {m && !menor && <p>≈ {m.kcal} kcal · {m.prot} g prot. · {m.carb} g carb. · {m.grasa} g grasas <small>(estimado)</small></p>}
    <div className="fit-actions"><button className="fit-primary" disabled={!valido} onClick={() => onItem({ alimento_id: alimento.id ?? null, nombre: alimento.nombre, gramos: Math.round(gramos), ...m! })}>Agregar</button><button onClick={onCerrar}>Volver</button></div>
  </div>
}

function Escanear({ menor, onItem, onCerrar }: { menor: boolean; onItem: (i: ItemNutri) => void; onCerrar: () => void }) {
  const [alimento, setAlimento] = useState<Alimento | null>(null)
  const [estado, setEstado] = useState('')
  const alLeer = useCallback(async (codigo: string) => {
    setEstado('Buscando producto…')
    try {
      const d = await fitApi(`alimentos?barras=${codigo}`)
      if (d.alimento) { setAlimento(d.alimento); setEstado('') } else setEstado('No encontramos ese producto con sus valores nutricionales. Cargalo a mano o buscá uno parecido.')
    } catch (e) { setEstado(mensajeError(e)) }
  }, [])
  if (alimento) return <Porcion alimento={alimento} menor={menor} onItem={onItem} onCerrar={onCerrar} />
  return <>{estado ? <><p role="status">{estado}</p><button onClick={() => setEstado('')}>Escanear otro</button> <button onClick={onCerrar}>Volver</button></> : <EscanerBarras onCodigo={alLeer} onCerrar={onCerrar} />}</>
}

function Buscar({ menor, onItem, onCerrar }: { menor: boolean; onItem: (i: ItemNutri) => void; onCerrar: () => void }) {
  const [q, setQ] = useState('')
  const [lista, setLista] = useState<Alimento[]>([])
  const [elegido, setElegido] = useState<Alimento | null>(null)
  useEffect(() => { if (q.trim().length < 2) { setLista([]); return } const t = setTimeout(() => fitApi(`alimentos?q=${encodeURIComponent(q)}`).then(d => setLista(d.alimentos)).catch(() => setLista([])), 250); return () => clearTimeout(t) }, [q])
  if (elegido) return <Porcion alimento={elegido} menor={menor} onItem={onItem} onCerrar={() => setElegido(null)} />
  return <div className="fit-form"><label>Buscar<input type="search" autoFocus placeholder="arroz, pollo, yogur…" value={q} onChange={e => setQ(e.target.value)} /></label>
    <ul className="fit-resultados">{lista.map(a => <li key={a.id}><button onClick={() => setElegido(a)}>{a.nombre}{a.marca && <small> · {a.marca}</small>}</button></li>)}</ul>
    {q.length >= 2 && !lista.length && <p>Sin resultados. Probá con otra palabra o cargalo a mano.</p>}<button onClick={onCerrar}>Volver</button></div>
}

function Manual({ menor, onItem, onCerrar }: { menor: boolean; onItem: (i: ItemNutri) => void; onCerrar: () => void }) {
  const [f, setF] = useState({ nombre: '', gramos: '', kcal: '', prot: '', carb: '', grasa: '' })
  const n = (v: string) => Number(v.replace(',', '.')) || 0
  return <div className="fit-card fit-form"><p className="fit-nota">Si no sabés los valores, poné solo el nombre y la cantidad: a tu profe igual le sirve.</p>
    <label>Qué comiste<input value={f.nombre} maxLength={200} onChange={e => setF({ ...f, nombre: e.target.value })} /></label>
    <div className="fit-filters">{([['gramos', 'Gramos (aprox.)'], ['kcal', 'kcal'], ['prot', 'Prot. g'], ['carb', 'Carb. g'], ['grasa', 'Grasas g']] as const).filter(([k]) => !menor || k === 'gramos').map(([k, l]) => <label key={k}>{l}<input inputMode="decimal" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>)}</div>
    <div className="fit-actions"><button className="fit-primary" disabled={!f.nombre.trim() || !(n(f.gramos) >= 1)} onClick={() => onItem({ alimento_id: null, nombre: f.nombre.trim(), gramos: Math.round(n(f.gramos)), kcal: Math.round(n(f.kcal)), prot: n(f.prot), carb: n(f.carb), grasa: n(f.grasa) })}>Agregar</button><button onClick={onCerrar}>Volver</button></div></div>
}

const MACROS_UI = [['kcal', 'kcal', ''], ['prot', 'Proteínas', ' g'], ['carb', 'Carbos', ' g'], ['grasa', 'Grasas', ' g']] as const
// Total de macros de una lista de alimentos, siempre presentado como estimación.
function ResumenMacros({ items }: { items: Pick<ItemNutri, 'kcal' | 'prot' | 'carb' | 'grasa'>[] }) {
  const t = totales(items)
  // Un recuadro de color por macro, con el número arriba y el nombre abajo: en pantallas
  // angostas el texto corrido separaba "46.5 g" de "proteínas" y se leía "proteínas · 0 g".
  return <div aria-live="polite" className="fit-macro-total"><p className="fit-nota">Total estimado</p>
    <div className="fit-macro-tiles">{MACROS_UI.map(([k, nombre, u]) => <div key={k} className={`fit-macro-tile fit-m-${k}`}><strong>{t[k]}{u}</strong><span>{nombre}</span></div>)}</div></div>
}
type Propuesta = { detectado: string; gramos: number; alimento: Alimento | null; fuente?: string; quitar?: boolean }
function FotoPlato({ fecha, menor, onItems, onRestantes, onCerrar }: { fecha: string; menor: boolean; onItems: (i: ItemNutri[], foto: string) => void; onRestantes: (r: number) => void; onCerrar: () => void }) {
  const [foto, setFoto] = useState('')
  const [propuesta, setPropuesta] = useState<Propuesta[] | null>(null)
  const [estado, setEstado] = useState('')
  const [analizando, setAnalizando] = useState(false)
  async function analizar(archivo?: File) {
    if (!archivo || analizando) return
    setAnalizando(true); setFoto(''); setEstado('Analizando la foto…'); setPropuesta(null)
    try {
      const imagen = await achicarImagen(archivo, 1024); setFoto(imagen)
      const d = await fitApi('nutricion/foto', 'POST', { imagen, fecha })
      onRestantes(d.restantes)
      if (d.vacia) { setEstado('No reconocimos comida en la foto. Probá con otra o cargala a mano.'); return }
      setPropuesta(d.items.map((x: any) => ({ detectado: x.detectado, gramos: x.gramos, alimento: x.alimento, fuente: x.fuente })))
      setEstado('')
    } catch (e) { setEstado(mensajeError(e)) } finally { setAnalizando(false) }
  }
  return <div className="fit-card fit-form">
    <h3>Escanear plato con IA</h3>
    <p className="fit-nota">Mostrá el plato completo, con buena luz. Después podés ajustar cada porción.</p>
    <label>Sacar foto<input type="file" accept="image/*" capture="environment" disabled={analizando} onChange={e => { void analizar(e.target.files?.[0]); e.target.value = '' }} /></label>
    <label>Elegir de la galería<input type="file" accept="image/*" disabled={analizando} onChange={e => { void analizar(e.target.files?.[0]); e.target.value = '' }} /></label>
    {foto && <img className="fit-foto-plato" src={foto} alt="Tu plato" />}
    {estado && <p role="status">{estado}</p>}
    {propuesta && <RevisarPropuesta key={foto} inicial={propuesta} menor={menor} onItems={items => onItems(items, foto)} onVolver={onCerrar} />}
    {!propuesta && <button type="button" onClick={onCerrar}>Volver</button>}
  </div>
}

// Paleta categórica validada (CVD y contraste) sobre el fondo oscuro de Fitness. El color sigue al
// alimento (su posición en la propuesta), no a su tamaño: quitar uno no repinta los demás.
const COLORES_PLATO = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767']
type Porcion = { color: number; nombre: string; gramos: number; kcal: number }
/**
 * El plato como torta: cada alimento ocupa la porción que le toca, por gramos (lo que se ve en el
 * plato) o por calorías (lo que aporta). Más de 8 alimentos se agrupan en "Otros".
 */
function PlatoTorta({ items, menor }: { items: Porcion[]; menor: boolean }) {
  const [medida, setMedida] = useState<'gramos' | 'kcal'>('gramos')
  const [activo, setActivo] = useState<number | null>(null)
  const m = menor ? 'gramos' : medida
  const ordenados = [...items].sort((a, b) => b[m] - a[m])
  const porciones = ordenados.length > 8
    ? [...ordenados.slice(0, 7), { color: 7, nombre: `Otros (${ordenados.length - 7})`, gramos: ordenados.slice(7).reduce((s, x) => s + x.gramos, 0), kcal: ordenados.slice(7).reduce((s, x) => s + x.kcal, 0) }]
    : ordenados
  const total = porciones.reduce((s, x) => s + x[m], 0)
  if (!total || !porciones.length) return null
  const unidad = m === 'gramos' ? 'g' : 'kcal'
  const R = 38, C = 50
  let angulo = -Math.PI / 2
  const arcos = porciones.map(p => {
    const frac = p[m] / total, desde = angulo, hasta = angulo + frac * 2 * Math.PI
    angulo = hasta
    const punto = (a: number) => `${C + R * Math.cos(a)} ${C + R * Math.sin(a)}`
    const d = frac >= 0.9999 ? `M ${C} ${C - R} A ${R} ${R} 0 1 1 ${C - 0.01} ${C - R} Z`
      : `M ${C} ${C} L ${punto(desde)} A ${R} ${R} 0 ${frac > 0.5 ? 1 : 0} 1 ${punto(hasta)} Z`
    return { ...p, d, pct: Math.round(frac * 100) }
  })
  const foco = activo === null ? null : arcos.find(a => a.color === activo) || null
  return <figure className="fit-plato">
    <figcaption className="fit-plato-cabecera"><strong>Tu plato</strong>
      {!menor && <div className="fit-plato-medida" role="group" aria-label="Repartir el plato por">
        <button type="button" aria-pressed={medida === 'gramos'} onClick={() => setMedida('gramos')}>Porción</button>
        <button type="button" aria-pressed={medida === 'kcal'} onClick={() => setMedida('kcal')}>Calorías</button></div>}</figcaption>
    <div className="fit-plato-cuerpo">
      <svg viewBox="0 0 100 100" className="fit-plato-svg" role="img" aria-label={`Tu plato por ${m === 'gramos' ? 'porción' : 'calorías'}: ${arcos.map(a => `${a.nombre} ${a.pct}%`).join(', ')}`}>
        <circle cx={C} cy={C} r={48} className="fit-plato-borde" />
        <circle cx={C} cy={C} r={R + 2} className="fit-plato-fondo" />
        {arcos.map(a => <path key={a.color} d={a.d} fill={COLORES_PLATO[a.color % 8]} className={`fit-plato-porcion${activo !== null && activo !== a.color ? ' fit-plato-atenuada' : ''}`}
          tabIndex={0} onMouseEnter={() => setActivo(a.color)} onMouseLeave={() => setActivo(null)} onFocus={() => setActivo(a.color)} onBlur={() => setActivo(null)} onClick={() => setActivo(v => v === a.color ? null : a.color)}>
          <title>{`${a.nombre}: ${a[m]} ${unidad} (${a.pct}%)`}</title></path>)}
      </svg>
      <ul className="fit-plato-leyenda">{arcos.map(a => <li key={a.color} className={activo !== null && activo !== a.color ? 'fit-plato-atenuada' : ''} onMouseEnter={() => setActivo(a.color)} onMouseLeave={() => setActivo(null)}>
        <span className="fit-plato-muestra" style={{ background: COLORES_PLATO[a.color % 8] }} aria-hidden /><span className="fit-plato-nombre">{a.nombre}</span>
        <span className="fit-plato-valor">{a[m]} {unidad} · <b>{a.pct}%</b></span></li>)}</ul>
    </div>
    <p className="fit-plato-detalle" aria-live="polite">{foco ? `${foco.nombre}: ${foco.gramos} g${menor ? '' : ` · ${foco.kcal} kcal`} · ${foco.pct}% del plato` : '\u00a0'}</p>
  </figure>
}

/**
 * Pasos del día, cargados a mano desde lo que marca el celu. Sin cargar se usa la actividad
 * habitual del test; cargados, los que pasan esa base suman calorías al objetivo.
 */
function Pasos({ fecha, pasos, extra, base, sumaKcal, menor, onGuardar }: { fecha: string; pasos?: number; extra: number; base: number | null; sumaKcal: boolean; menor: boolean; onGuardar: (v: number | null) => Promise<void> }) {
  const [editando, setEditando] = useState(false)
  const [valor, setValor] = useState('')
  const [guardando, setGuardando] = useState(false)
  useEffect(() => { setEditando(false) }, [fecha])
  const n = Number(valor.replace(/\D/g, ''))
  const valido = valor.trim() !== '' && n >= 0 && n <= 100000
  async function guardar(v: number | null) { setGuardando(true); try { await onGuardar(v); setEditando(false) } finally { setGuardando(false) } }
  const detalle = pasos === undefined
    ? `Sin cargar: usamos tu actividad habitual${base ? ` (~${miles(base)} pasos)` : ''}.`
    : menor || !sumaKcal ? 'Tu profe los ve en tu semana.'
    : extra > 0 ? `+${miles(extra)} kcal a tu objetivo por caminar más de lo habitual.`
    : `Dentro de tu actividad habitual${base ? ` (~${miles(base)})` : ''}: no suman extra.`
  return <section className="fit-pasos" aria-label="Pasos del día">
    <span className="fit-pasos-ico" aria-hidden>👟</span>
    {!editando ? <>
      <div className="fit-pasos-txt"><strong>{pasos === undefined ? 'Pasos' : `${miles(pasos)} pasos`}</strong><small>{detalle}</small></div>
      {!menor && extra > 0 && <b className="fit-pasos-extra">+{miles(extra)}</b>}
      <button type="button" onClick={() => { setValor(pasos === undefined ? '' : String(pasos)); setEditando(true) }}>{pasos === undefined ? 'Cargar' : 'Editar'}</button>
    </> : <form className="fit-pasos-form" onSubmit={e => { e.preventDefault(); if (valido) void guardar(n) }}>
      <input autoFocus aria-label="Pasos del día" inputMode="numeric" placeholder="Ej.: 8500" value={valor} onChange={e => setValor(e.target.value.replace(/\D/g, '').slice(0, 6))} />
      <button type="submit" className="fit-primary" disabled={!valido || guardando}>{guardando ? '…' : 'Guardar'}</button>
      {pasos !== undefined && <button type="button" disabled={guardando} onClick={() => void guardar(null)}>Quitar</button>}
      <button type="button" aria-label="Cancelar" onClick={() => setEditando(false)}>×</button>
      <small className="fit-pasos-ayuda">Copialos de Salud (iPhone) o Google Fit / Samsung Health. Si no los cargás, no pasa nada.</small>
    </form>}
  </section>
}
