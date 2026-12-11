'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AVISO_PREVIO_SEG, descansoAlMarcar, descansoRestante, duracionMin, llevaAvisoPrevio, type Descanso, formatoKg, progreso, sugerencia, textoUltimaVez, type Registro, type UltimaVez } from '@/lib/fitness/entreno'
import { etiquetaReps, segundosSerie, type SesionFitPlan } from '@/lib/fitness/sesiones'
import { MediaConObjetivo, MiniaturaEjercicio, ZonaChip } from './SesionVista'
import FinSesion from './FinSesion'
import { borrarLocal, borrarPantalla, enviar, guardarLocal, guardarPantalla, leerLocal, leerPantalla, SinSenal, type Logros } from './entrenoLocal'
import { pitido, vibrar } from './efectos'
import { activarPush } from '@/components/fitness/PushNotifications'
import { ETIQUETA_BLOQUE, modoBloque, resumenBloque } from '@/lib/fitness/bloques'
import TimerBloque from './TimerBloque'
import RelojSerie from './RelojSerie'
import { semaforo } from '@/lib/fitness/bienestar'
import { todayLocal } from '@/lib/localDate'
import { EXTRAS_VACIOS, ETIQUETA_SERIE, TIPOS_CON_SUB, cargaNeta, recordEnVivo, repsPorLado, sumarAMejor, volumenSerie, type ExtraSerie, type ExtrasSesion, type Mejor } from '@/lib/fitness/seriesExtra'
import { Aproximacion, CalculadoraDiscos, CambiarEjercicio, NotaHoy, NotasArriba, guardarPref, leerConfigDiscos, leerPref, type PrefEjercicio } from './EntrenoExtras'
import { fitApi, mensajeError } from './api'

type SesionDetalle = SesionFitPlan & { inicio_at?: string | null; bloques: any[] }
type Sub = { kg: string; reps: string }
type Borrador = { kg: string; reps: string; rir: string; izq: string; der: string; sub: Sub[] }
const CARITAS: Record<number, string> = { 1: '😌', 2: '😊', 3: '🙂', 4: '😐', 5: '😕', 6: '😮‍💨', 7: '😤', 8: '😣', 9: '🥵', 10: '😵' }
const ESFUERZO = ['Muy suave', 'Suave', 'Fácil', 'Moderado', 'Algo exigente', 'Exigente', 'Muy exigente', 'Muy duro', 'Casi máximo', 'Máximo']
const mmss = (seg: number) => `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`

// Le avisa al servidor del descanso para que mande el push aunque la app quede cerrada.
// Sin señal o sin migración no pasa nada: el contador de la pantalla sigue andando igual.
function avisarDescanso(d: (Descanso & { siguiente?: string }) | null) {
  void fetch('/api/fitness/descanso', d ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d), keepalive: true } : { method: 'DELETE', keepalive: true }).catch(() => {})
}
const permisoAvisos = () => typeof Notification === 'undefined' ? 'unsupported' : Notification.permission

// Registro inicial: lo que quedó en el celu manda (puede tener series sin enviar); si no, lo del servidor.
function registroInicial(userId: number, s: SesionDetalle): Registro {
  const local = leerLocal(userId, s.id)
  if (local) return local
  const series = s.bloques.flatMap(b => b.ejercicios.flatMap((e: any) => e.series.filter((r: any) => r.real).map((r: any) => ({
    serie_plan_id: r.id, reps: Number(r.real.reps), kg: Number(r.real.kg), rir: r.real.rir === null ? null : Number(r.real.rir), hecha_at: r.real.hecha_at,
    ...(r.real.extra ? { extra: r.real.extra } : {}),
  }))))
  const rpe_ejercicios = s.bloques.flatMap(b => b.ejercicios.filter((e: any) => e.rpe_real).map((e: any) => ({ sesion_ejercicio_id: e.id, rpe: Number(e.rpe_real) })))
  return { sesion_id: s.id, inicio_at: s.inicio_at || new Date().toISOString(), series, rpe_ejercicios, fin: null }
}

// Confetti hecho con CSS: no vale sumar una librería por un festejo de dos segundos.
function Confetti({ n = 48 }: { n?: number }) {
  const piezas = useMemo(() => Array.from({ length: n }, (_, i) => ({ left: Math.random() * 100, delay: Math.random() * 0.8, color: ['#ff7a1a', '#ff9d4d', '#fff', '#22c55e', '#facc15'][i % 5], giro: Math.random() * 720, deriva: (Math.random() - 0.5) * 160, dur: 2.2 + Math.random() * 1.4 })), [n])
  return <div className="fit-confetti" aria-hidden>{piezas.map((p, i) => <i key={i} style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, background: p.color, ['--giro' as any]: `${p.giro}deg`, ['--deriva' as any]: `${p.deriva}px` }} />)}</div>
}

export default function EntrenoModo({ sesion: original, ultimas, userId, onSalir, mejores = [], extras, onRecargar }: {
  sesion: SesionDetalle; ultimas: UltimaVez[]; userId: number; onSalir: () => void
  mejores?: { ejercicio_id: number; kg: number; rm: number }[]; extras?: ExtrasSesion | null; onRecargar?: () => void
}) {
  const ex = extras ?? EXTRAS_VACIOS
  const [reg, setReg] = useState<Registro>(() => registroInicial(userId, original))
  const [bajo, setBajo] = useState(false)
  const ajustada = !!(reg.ajuste || ex.ajuste)
  useEffect(() => {
    let vigente = true
    if (ex.ejercicios.length) fetch(`/api/fit/checkin?fecha=${todayLocal()}`).then(r => r.json()).then(d => {
      if (vigente && d.checkin) setBajo(semaforo(d.checkin.puntaje) === 'rojo')
    }).catch(() => {})
    return () => { vigente = false }
  }, [original.id, ex.ejercicios.length])
  const sesion = useMemo(() => ajustada ? { ...original, bloques: original.bloques.map(b => b.tipo !== 'fuerza' ? b : {
    ...b, ejercicios: b.ejercicios.map((e: any) => {
      const efectivas = e.series.filter((s: any) => s.tipo === 'efectiva')
      const quitar = efectivas.length > 1 ? efectivas.at(-1).id : null
      return { ...e, series: e.series.filter((s: any) => s.id !== quitar).map((s: any) => s.tipo === 'efectiva'
        ? { ...s, rir_obj: Math.max(3, Number(s.rir_obj)) } : s) }
    })
  }) } : original, [original, ajustada])
  const pasos = useMemo(() => sesion.bloques.flatMap(b => b.ejercicios.map((e: any) => ({ bloque: b, ej: e }))), [sesion])
  // Al volver (Continuar, recarga, se cerró la pestaña) se retoma donde quedó: el ejercicio
  // guardado o, si no hay, el primero con series sin marcar. El descanso sigue corriendo si
  // todavía no venció.
  const [inicio] = useState(() => {
    const guardado = leerPantalla(userId, sesion.id)
    const marcadas = new Set(reg.series.map(s => s.serie_plan_id))
    const pendiente = pasos.findIndex(p => p.ej.series.some((s: any) => !marcadas.has(s.id)))
    const p = guardado && guardado.paso >= 0 && guardado.paso < pasos.length ? guardado.paso : Math.max(0, pendiente)
    const fin = guardado?.descansoFin && guardado.descansoFin > Date.now() ? guardado.descansoFin : null
    return { paso: p, bloque: pasos[p] ? sesion.bloques.indexOf(pasos[p].bloque) : 0, fin, total: fin ? guardado!.descansoTotal : 0, tipo: (guardado?.descansoTipo || 'serie') as Descanso['tipo'] }
  })
  const [paso, setPaso] = useState(inicio.paso)
  const [bloqueAbierto, setBloqueAbierto] = useState<number | null>(inicio.bloque)
  const [borradores, setBorradores] = useState<Record<number, Borrador>>({})
  const [descansoFin, setDescansoFin] = useState<number | null>(inicio.fin)
  const [ahora, setAhora] = useState(Date.now())
  const [envio, setEnvio] = useState<'ok' | 'pendiente' | 'enviando'>('ok')
  const [error, setError] = useState('')
  const [cierre, setCierre] = useState<{ rpe: number | null; min: string; comentario: string } | null>(null)
  const [terminado, setTerminado] = useState(false)
  const [logros, setLogros] = useState<Logros>(null)
  const [dir, setDir] = useState<'adelante' | 'atras'>('adelante')
  const [festejoSerie, setFestejoSerie] = useState<{ id: number; n: number; texto: string; record?: boolean } | null>(null)
  const [descansoId, setDescansoId] = useState(0)
  const [descansoTotal, setDescansoTotal] = useState(inicio.total)
  const [descansoTipo, setDescansoTipo] = useState<Descanso['tipo']>(inicio.tipo)
  // Terminó sin señal: el festejo se muestra igual con lo que hay en el celu, y el envío
  // sigue pendiente (se manda solo cuando vuelve la señal o al abrir la app).
  const [finSinSenal, setFinSinSenal] = useState(false)
  useEffect(() => {
    guardarPantalla(userId, sesion.id, { paso, descansoFin, descansoTotal, descansoTipo })
  }, [userId, sesion.id, paso, descansoFin, descansoTotal, descansoTipo])
  // Pantalla encendida durante todo el entreno: con el celu apoyado en el banco se apagaba
  // a mitad del descanso. El navegador suelta el bloqueo al pasar a segundo plano, así que
  // se vuelve a pedir al regresar.
  useEffect(() => {
    let lock: any = null
    const pedir = async () => {
      try { if (document.visibilityState === 'visible' && 'wakeLock' in navigator) lock = await (navigator as any).wakeLock.request('screen') } catch { /* sin permiso o sin soporte */ }
    }
    void pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => { document.removeEventListener('visibilitychange', pedir); try { lock?.release() } catch {} }
  }, [])
  const [permiso, setPermiso] = useState<string>('unsupported')
  const [timer, setTimer] = useState<any>(null)
  // El contador de una serie por tiempo («30 seg»): el profe lo prende en el ejercicio.
  const [cuenta, setCuenta] = useState<{ id: number; fin: number; total: number; paso: number; datos: Borrador } | null>(null)
  const [duraciones, setDuraciones] = useState<Record<number, string>>({})
  const completarCuenta = useRef<() => void>(() => {})
  const cuentaCompletada = useRef<number | null>(null)
  useEffect(() => setPermiso(permisoAvisos()), [])
  const ultimo = useRef(reg)

  // ─── Lados, mancuernas, asistidos, récords, notas y "máquina ocupada" ───────
  const [prefs, setPrefs] = useState<Record<number, PrefEjercicio>>({})
  const [discos, setDiscos] = useState<number | null>(null)
  const [cambiar, setCambiar] = useState(false)
  // El festejo de récord queda tapado por el descanso que arranca al instante: se repite adentro.
  const [recordDescanso, setRecordDescanso] = useState<string | null>(null)
  const infoEj = (id: number) => ex.ejercicios.find(x => x.id === id)
  const pref = (id: number) => prefs[id] ?? leerPref(userId, id)
  const esAsistido = (e: any) => !!infoEj(e.ejercicio_id)?.asistido
  const esUnilateral = (e: any) => !!infoEj(e.ejercicio_id)?.unilateral
  const conMancuernas = (e: any) => /mancuern/i.test(infoEj(e.ejercicio_id)?.equipamiento || '')
  const modoLados = (e: any) => pref(e.ejercicio_id).lados ?? esUnilateral(e)
  const modoMancuerna = (e: any) => !esAsistido(e) && (pref(e.ejercicio_id).mancuerna ?? (conMancuernas(e) && !esUnilateral(e)))
  const cambiarPref = (e: any, p: PrefEjercicio) => { const n = { ...pref(e.ejercicio_id), ...p }; guardarPref(userId, e.ejercicio_id, n); setPrefs(x => ({ ...x, [e.ejercicio_id]: n })) }
  // La marca a superar: la del historial más lo que ya marcó hoy (al retomar). Un ejercicio
  // que hace por primera vez no tiene marca: esa sesión es la base, no un récord.
  const mejoresRef = useRef<Map<number, Mejor> | null>(null)
  if (!mejoresRef.current) {
    const m = new Map<number, Mejor>(mejores.map(x => [x.ejercicio_id, { kg: x.kg, rm: x.rm }]))
    const ejDeSerie = new Map<number, number>(pasos.flatMap(p => p.ej.series.map((r: any) => [r.id, p.ej.ejercicio_id] as [number, number])))
    for (const r of reg.series) { const id = ejDeSerie.get(r.serie_plan_id); if (id !== undefined && m.has(id)) m.set(id, sumarAMejor(m.get(id), r.kg, r.reps, r.rir)) }
    mejoresRef.current = m
  }
  const notaFija = (ejId: number) => reg.notas_ejercicio?.find(n => n.ejercicio_id === ejId)?.texto ?? ex.notas_fijas.find(n => n.ejercicio_id === ejId)?.texto ?? ''
  const notaHoy = (seId: number) => reg.notas_sesion?.find(n => n.sesion_ejercicio_id === seId)?.texto ?? ex.notas_hoy.find(n => n.sesion_ejercicio_id === seId)?.texto ?? ''
  const ponerNotaFija = (ejId: number, texto: string) => setReg(r => ({ ...r, notas_ejercicio: [...(r.notas_ejercicio ?? []).filter(n => n.ejercicio_id !== ejId), { ejercicio_id: ejId, texto }] }))
  const ponerNotaHoy = (seId: number, texto: string) => setReg(r => ({ ...r, notas_sesion: [...(r.notas_sesion ?? []).filter(n => n.sesion_ejercicio_id !== seId), { sesion_ejercicio_id: seId, texto }] }))
  async function volverAlOriginal(seId: number) {
    try { await fitApi(`entreno/reemplazo?sesion_ejercicio_id=${seId}`, 'DELETE'); onRecargar?.() }
    catch (e) { setError(navigator.onLine ? mensajeError(e) : 'Para volver al ejercicio original hace falta conexión.') }
  }

  const sincronizar = useCallback(async (r: Registro) => {
    setEnvio('enviando')
    try {
      const { estado, logros } = await enviar(r)
      if (ultimo.current !== r) return
      setEnvio('ok'); setError('')
      if (estado !== 'guardada') { borrarLocal(userId, r.sesion_id); borrarPantalla(userId, r.sesion_id); setLogros(logros); setFinSinSenal(false); setTerminado(true) }
    } catch (e) {
      setEnvio('pendiente')
      if (!(e instanceof SinSenal)) setError(e instanceof Error ? e.message : 'No se pudo guardar.')
      // Sin señal al cerrar: antes el cliente quedaba en el formulario, sin festejo. El
      // registro con `fin` ya está en el celu y enviarPendientes lo manda después.
      else if (r.fin) { borrarPantalla(userId, r.sesion_id); setFinSinSenal(true); setTerminado(true) }
    }
  }, [userId])

  // Cada cambio se guarda al instante en el celu y se envía con una pausa corta para no mandar un pedido por tecla.
  useEffect(() => {
    ultimo.current = reg; guardarLocal(userId, reg)
    const t = setTimeout(() => void sincronizar(reg), reg.fin ? 0 : 800)
    return () => clearTimeout(t)
  }, [reg, userId, sincronizar])
  useEffect(() => { const f = () => void sincronizar(ultimo.current); window.addEventListener('online', f); return () => window.removeEventListener('online', f) }, [sincronizar])
  useEffect(() => { if (!descansoFin && !cuenta) return; const t = setInterval(() => setAhora(Date.now()), 250); return () => clearInterval(t) }, [descansoFin, cuenta])
  const restanteCuenta = cuenta ? descansoRestante(cuenta.fin, ahora) : 0
  useEffect(() => {
    if (!cuenta) return
    if (restanteCuenta > 0 && restanteCuenta <= 3) vibrar(40)
    if (restanteCuenta === 0) { if (!document.hidden) pitido([660, 880, 1100], 220); vibrar([300, 120, 300]); if (cuentaCompletada.current !== cuenta.fin) { cuentaCompletada.current = cuenta.fin; completarCuenta.current() }; setCuenta(null) }
  }, [restanteCuenta, cuenta])
  const restante = descansoRestante(descansoFin, ahora)
  useEffect(() => { if (descansoFin && restante > 0 && restante <= 3) vibrar(40) }, [restante, descansoFin])
  // "Te quedan 10 segundos": un pitido y vibración. Con la app en segundo plano lo avisa el push.
  useEffect(() => {
    if (descansoFin && restante === AVISO_PREVIO_SEG && llevaAvisoPrevio(descansoTotal / 1000) && !document.hidden) { pitido([880]); vibrar([120, 80, 120]) }
  }, [restante, descansoFin, descansoTotal])
  useEffect(() => {
    if (descansoFin && restante === 0) {
      if (!document.hidden) pitido([660, 880, 1100], 220)
      vibrar([300, 120, 300]); setDescansoFin(null); setRecordDescanso(null)
    }
  }, [restante, descansoFin])

  completarCuenta.current = () => {
    if (!cuenta || ultimo.current.series.some(s => s.serie_plan_id === cuenta.id)) return
    const { datos, paso: origen } = cuenta
    const kg = Number(datos.kg.replace(',', '.')), reps = Number(datos.reps), rir = datos.rir === '' ? null : Number(datos.rir)
    setReg(r => r.series.some(s => s.serie_plan_id === cuenta.id) ? r : ({ ...r, series: [...r.series, { serie_plan_id: cuenta.id, kg, reps, rir, hecha_at: new Date().toISOString() }] }))
    const d = descansoAlMarcar(pasos[origen].ej, new Set([...ultimo.current.series.map(s => s.serie_plan_id), cuenta.id]), origen < pasos.length - 1)
    if (d) iniciarDescanso(d, d.tipo === 'ejercicio' ? pasos[origen + 1]?.ej.nombre : undefined)
  }
  const hechas = new Map(reg.series.map(s => [s.serie_plan_id, s]))
  const prog = progreso(sesion, reg.series)
  const festejo = !!(logros?.records.length || logros?.medallas.length)
  if (terminado) return <div className="fx-fin-envoltura"><Confetti n={festejo ? 110 : 56} />
    {finSinSenal && <p role="status" className="fx-fin-pendiente">Sin señal: tu entrenamiento quedó guardado en el celu y se le envía a tu profe solo cuando vuelva la conexión.</p>}
    <FinSesion hechas={prog.hechas} total={prog.total} rpe={reg.fin?.rpe_sesion} minutos={reg.fin?.duracion_real_min} logros={logros} onSalir={onSalir} /></div>

  if (cierre) return <section className="fit-card fit-form"><h2>¿Cómo te fue?</h2>
    {/* "Finalizar" no avisaba si quedaban series: el festejo mostraba 70% sin haberlo anticipado. */}
    {prog.total - prog.hechas > 0 && !reg.fin && <p role="note" className="fx-aviso-pendientes">Te {prog.total - prog.hechas === 1 ? 'queda 1 serie' : `quedan ${prog.total - prog.hechas} series`} sin marcar. Si terminás igual, quedan como no hechas.</p>}
    <fieldset><legend>Esfuerzo de toda la sesión (RPE)</legend><div className="fit-rpe">{Array.from({ length: 10 }, (_, i) => i + 1).map(n => <button key={n} type="button" aria-label={`${n}: ${ESFUERZO[n - 1]}`} title={ESFUERZO[n - 1]} aria-pressed={cierre.rpe === n} onClick={() => setCierre({ ...cierre, rpe: n })}><span aria-hidden>{CARITAS[n] || ''}</span>{n}</button>)}</div></fieldset>
    <label>Duración (minutos)<input type="number" inputMode="numeric" min={1} max={720} value={cierre.min} onChange={e => setCierre({ ...cierre, min: e.target.value })} /></label>
    <label>Comentario para tu profe (opcional)<textarea maxLength={2000} value={cierre.comentario} onChange={e => setCierre({ ...cierre, comentario: e.target.value })} /></label>
    {error && <p role="alert" className="fit-error">{error}</p>}
    {envio === 'pendiente' && reg.fin && <p role="status">Guardado en el celu. Se envía solo cuando vuelva la señal.</p>}
    <div className="fit-actions"><button className="fit-primary" disabled={!cierre.rpe || !(Number(cierre.min) >= 1) || envio === 'enviando'} onClick={() => setReg(r => ({ ...r, fin: { rpe_sesion: cierre.rpe!, duracion_real_min: Math.min(720, Math.round(Number(cierre.min))), comentario: cierre.comentario, fecha: todayLocal() } }))}>{envio === 'enviando' ? 'Enviando…' : 'Terminar sesión'}</button>
      {!reg.fin && <button onClick={() => setCierre(null)}>Seguir entrenando</button>}</div></section>

  if (!pasos.length) return <section className="fit-card fit-empty"><h2>{sesion.titulo}</h2><p>Esta sesión no tiene ejercicios cargados. Avisale a tu profe.</p><button onClick={onSalir}>Volver</button></section>
  const { bloque, ej } = pasos[paso]
  const ult = ultimas.find(u => u.ejercicio_id === ej.ejercicio_id)
  const rpeEj = reg.rpe_ejercicios.find(r => r.sesion_ejercicio_id === ej.id)?.rpe
  const borrador = (serie: any): Borrador => {
    const real = hechas.get(serie.id)
    if (borradores[serie.id]) return borradores[serie.id]
    if (real) {
      const x = real.extra as ExtraSerie | undefined
      return { kg: String(real.kg), reps: String(real.reps), rir: real.rir === null ? '' : String(real.rir),
        izq: String(x?.lados?.izq ?? real.reps), der: String(x?.lados?.der ?? real.reps), sub: (x?.sub ?? []).map(t => ({ kg: String(t.kg), reps: String(t.reps) })) }
    }
    const s = sugerencia(serie, ult)
    const lado = repsPorLado(serie.reps_obj) || s.reps
    return { kg: String(s.kg), reps: String(s.reps), rir: serie.rir_obj == null ? '' : String(serie.rir_obj), izq: String(lado), der: String(lado), sub: [] }
  }
  function marcar(serie: any) {
    if (cuenta?.id === serie.id) setCuenta(null)
    if (hechas.has(serie.id)) { setReg(r => ({ ...r, fin: null, series: r.series.filter(s => s.serie_plan_id !== serie.id) })); return }
    const b = borrador(serie), kg = Number(b.kg.replace(',', '.')), rir = b.rir === '' ? null : Number(b.rir)
    const lados = modoLados(ej) ? { izq: Number(b.izq), der: Number(b.der) } : null
    // En un unilateral la serie guarda el lado más flojo (el que se compara con el objetivo "10 por lado").
    const reps = lados ? Math.min(lados.izq, lados.der) : Number(b.reps)
    const sub = TIPOS_CON_SUB.has(serie.tipo) ? b.sub.filter(x => x.kg.trim() !== '' || x.reps.trim() !== '').map(x => ({ kg: Number(x.kg.replace(',', '.')), reps: Number(x.reps) })) : []
    const repsOk = (n: number) => Number.isInteger(n) && n >= 0 && n <= 1000
    if (!(kg >= 0 && kg <= 2000) || !repsOk(reps) || (lados && !(repsOk(lados.izq) && repsOk(lados.der))) || (rir !== null && !(rir >= 0 && rir <= 10))
      || sub.some(x => !(x.kg >= 0 && x.kg <= 2000) || !repsOk(x.reps))) { setError('Revisá kilos, repeticiones y RIR de la serie.'); return }
    setError('')
    const mancuerna = modoMancuerna(ej)
    const extra: ExtraSerie | undefined = lados || sub.length || mancuerna
      ? { ...(lados ? { lados } : {}), ...(sub.length ? { sub } : {}), ...(mancuerna ? { mancuerna: true } : {}) } : undefined
    setReg(r => ({ ...r, fin: null, series: [...r.series, { serie_plan_id: serie.id, kg, reps, rir, hecha_at: new Date().toISOString(), ...(extra ? { extra } : {}) }] }))
    vibrar(30)
    // Récord en el momento. Los asistidos se miden por carga neta en el historial, acá no.
    const previo = mejoresRef.current!.get(ej.ejercicio_id)
    const rec = esAsistido(ej) || serie.tipo === 'aproximacion' ? null : recordEnVivo(kg, reps, rir, previo)
    if (previo && !esAsistido(ej)) mejoresRef.current!.set(ej.ejercicio_id, sumarAMejor(previo, kg, reps, rir))
    if (rec) { vibrar([60, 40, 60, 40, 140]); pitido([880, 1100, 1320], 150) }
    const vol = volumenSerie(kg, reps, extra)
    const textoRecord = rec ? (rec.tipo === 'kg' ? `🏆 Récord · ${formatoKg(rec.valor)} kg` : `🏆 Récord · 1RM estimado ${formatoKg(rec.valor)} kg`) : null
    setRecordDescanso(textoRecord)
    setFestejoSerie({ id: serie.id, n: Date.now(), record: !!rec, texto: textoRecord ?? (vol > 0 ? `+${formatoKg(vol)} kg` : '¡Hecha!') })
    const d = descansoAlMarcar(ej, new Set([...hechas.keys(), serie.id]), paso < pasos.length - 1)
    if (d) iniciarDescanso(d, d.tipo === 'ejercicio' ? pasos[paso + 1]?.ej.nombre : undefined)
  }
  function iniciarDescanso(d: Descanso, siguiente?: string) {
    setDescansoId(id => id + 1)
    pitido([]) // desbloquea el audio con este toque, para que después pueda sonar solo
    setDescansoFin(Date.now() + d.seg * 1000); setDescansoTotal(d.seg * 1000); setDescansoTipo(d.tipo); setAhora(Date.now())
    avisarDescanso({ ...d, siguiente })
  }
  function sumarDescanso(ms: number) {
    if (!descansoFin) return
    const fin = Math.max(Date.now() + 1000, descansoFin + ms)
    setDescansoFin(fin); setDescansoTotal(t => Math.max(1000, t + ms))
    avisarDescanso({ seg: Math.max(1, Math.ceil((fin - Date.now()) / 1000)), tipo: descansoTipo, siguiente: descansoTipo === 'ejercicio' ? pasos[paso + 1]?.ej.nombre : undefined })
  }
  function saltarDescanso() { setDescansoFin(null); setRecordDescanso(null); avisarDescanso(null) }
  async function pedirAvisos() { await activarPush(); setPermiso(permisoAvisos()) }
  const ir = (n: number) => { setDir(n > paso ? 'adelante' : 'atras'); setPaso(n); setBloqueAbierto(sesion.bloques.indexOf(pasos[n].bloque)); vibrar(10); requestAnimationFrame(() => document.getElementById(`ejercicio-${n}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })) }
  const ejHecho = ej.series.length > 0 && ej.series.every((x: any) => hechas.has(x.id))
  const editar = (id: number, campo: Exclude<keyof Borrador, 'sub'>, valor: string, serie: any) => setBorradores(b => ({ ...b, [id]: { ...borrador(serie), [campo]: valor } }))
  const editarSub = (serie: any, k: number, campo: keyof Sub, valor: string) => setBorradores(b => { const actual = borrador(serie); return { ...b, [serie.id]: { ...actual, sub: actual.sub.map((x, i) => i === k ? { ...x, [campo]: valor } : x) } } })
  const agregarSub = (serie: any) => setBorradores(b => {
    const actual = borrador(serie), base = Number((actual.sub.at(-1)?.kg || actual.kg).replace(',', '.')) || 0
    // En el drop set cada bajada arranca con ~20 % menos; en rest-pause y myo-reps, el mismo peso.
    const kg = serie.tipo === 'drop' ? Math.max(0, Math.round(base * 0.8 / 2.5) * 2.5) : base
    return { ...b, [serie.id]: { ...actual, sub: [...actual.sub, { kg: kg ? String(kg) : '', reps: '' }] } }
  })
  const quitarSub = (serie: any, k: number) => setBorradores(b => { const actual = borrador(serie); return { ...b, [serie.id]: { ...actual, sub: actual.sub.filter((_, i) => i !== k) } } })
  // Peso de referencia para la calculadora (la próxima serie sin marcar) y la aproximación (la primera efectiva).
  const pendiente = ej.series.find((x: any) => !hechas.has(x.id))
  const kgDe = (x: any) => x ? Number(borrador(x).kg.replace(',', '.')) || 0 : 0
  const kgReferencia = kgDe(pendiente ?? ej.series[ej.series.length - 1])
  const efectiva = ej.series.find((x: any) => x.tipo === 'efectiva')
  const ejEmpezado = ej.series.some((x: any) => hechas.has(x.id))
  const cambio = ex.reemplazos.find(x => x.sesion_ejercicio_id === ej.id)
  const previaNota = ex.notas_previas.find(n => n.ejercicio_id === ej.ejercicio_id)
  const netaRef = esAsistido(ej) ? cargaNeta(kgReferencia, ex.peso) : null

  const etiquetaPaso = (i: number) => {
    const e = pasos[i].ej
    if (!e.superserie_grupo) return String(i + 1)
    const grupo = pasos.filter(x => x.bloque === pasos[i].bloque && x.ej.superserie_grupo === e.superserie_grupo)
    return `${e.superserie_grupo}${grupo.findIndex(x => x.ej === e) + 1}`
  }
  const grupoActual = ej.superserie_grupo ? pasos.filter(x => x.bloque === bloque && x.ej.superserie_grupo === ej.superserie_grupo) : []

  const contenido = (<div key={paso} className={`fit-paso fit-paso-${dir}`}>

    {grupoActual.length > 1 && <p className="fx-superserie">{grupoActual.length === 2 ? 'Biserie' : 'Superserie'} {ej.superserie_grupo} · {grupoActual.length} ejercicios</p>}
    <p className="fx-paso-n">Ejercicio {paso + 1} de {pasos.length} · {ETIQUETA_BLOQUE[bloque.tipo as keyof typeof ETIQUETA_BLOQUE] ?? bloque.tipo}{bloque.nombre ? ` · ${bloque.nombre}` : ''}</p>
    <h2 className="fx-ej-titulo fx-display">{ej.nombre}</h2>
    {ejHecho && <p className="fit-ej-hecho" role="status">💪 Ejercicio completo</p>}
    {resumenBloque(bloque) && <div className="fit-bloque-timer"><p>⏱ {resumenBloque(bloque)}</p>{modoBloque(bloque) !== 'vueltas' && <button className="fx-boton fx-boton-lleno" disabled={!!cuenta || !!descansoFin} onClick={() => setTimer(bloque)}>▶ Abrir el timer</button>}</div>}
    <p className="fit-ultima">{textoUltimaVez(ult)}</p>
    {cambio && <p className="fx-cambio" role="status">🔁 Lo cambiaste por máquina ocupada · el plan tenía <strong>{cambio.original}</strong></p>}
    {modoBloque(bloque) === 'series' && <div className="fx-herramientas" role="group" aria-label="Herramientas del ejercicio">
      {!esAsistido(ej) && !conMancuernas(ej) && <button type="button" className="fx-pildora" onClick={() => setDiscos(kgReferencia)}>🧮 Discos</button>}
      {esUnilateral(ej) && <button type="button" className="fx-pildora" aria-pressed={modoLados(ej)} onClick={() => cambiarPref(ej, { lados: !modoLados(ej) })}>↔ Cada lado</button>}
      {((conMancuernas(ej) && !esUnilateral(ej)) || pref(ej.ejercicio_id).mancuerna) && !esAsistido(ej) && <button type="button" className="fx-pildora" aria-pressed={modoMancuerna(ej)} title="El peso que cargás es el de cada mancuerna: el volumen cuenta las dos" onClick={() => cambiarPref(ej, { mancuerna: !modoMancuerna(ej) })}>Kg de cada mancuerna</button>}
      {!ejEmpezado && (cambio
        ? <button type="button" className="fx-pildora" onClick={() => void volverAlOriginal(ej.id)}>↩ Volver al original</button>
        : <button type="button" className="fx-pildora" onClick={() => setCambiar(true)}>🔁 Máquina ocupada</button>)}
    </div>}
    {ej.notas_profe && <p className="fit-prewrap fx-nota-profe">📝 {ej.notas_profe}</p>}
    <NotasArriba key={`nota-${ej.ejercicio_id}`} fija={notaFija(ej.ejercicio_id)} previa={previaNota} onFija={t => ponerNotaFija(ej.ejercicio_id, t)} />
    {modoBloque(bloque) === 'series' && <p className="fx-objetivo">Objetivo del plan · descanso {mmss(Number(ej.descanso_seg) || 0)}{paso < pasos.length - 1 && ` · al terminar ${mmss(Number(ej.descanso_post_seg ?? ej.descanso_seg) || 0)}`}{ej.tempo && ` · tempo ${ej.tempo}`}</p>}
    {modoBloque(bloque) === 'series' && !ejEmpezado && !esAsistido(ej) && !modoMancuerna(ej) && efectiva && !ej.series.some((x: any) => x.tipo === 'aproximacion')
      && <Aproximacion kg={kgDe(efectiva)} barra={leerConfigDiscos(userId).barra} />}
    {error && <p role="alert" className="fit-error">{error}</p>}

    <div className="fx-tabla-series">
      <div className="fx-tabla-cab" aria-hidden><span>SERIE</span><span>{modoLados(ej) ? 'IZQ · DER' : 'REPS'}</span><span>{esAsistido(ej) ? 'AYUDA' : modoMancuerna(ej) ? 'KG C/U' : 'KG'}</span><span>RIR</span><span>✓</span></div>
      <ol className="fit-series-reg fx-series">{ej.series.map((serie: any, i: number) => { const b = borrador(serie), hecha = hechas.has(serie.id)
        return <li key={serie.id} className={hecha ? 'fit-serie-hecha' : ''} style={{ ['--i' as any]: i }}>
          {festejoSerie && festejoSerie.id === serie.id && hecha && <span key={festejoSerie.n} className={festejoSerie.record ? 'fit-burst fx-burst-record' : 'fit-burst'} aria-hidden>{Array.from({ length: 10 }, (_, k) => <i key={k} style={{ ['--k' as any]: k }} />)}<b>{festejoSerie.texto}</b></span>}
          <span className="fx-serie-n"><strong>{i + 1}</strong>{serie.tipo !== 'efectiva' && <em>{ETIQUETA_SERIE[serie.tipo] ?? serie.tipo}</em>}</span>
          {modoLados(ej)
            ? <div className="fx-lados">
              <label><span className="fx-sr">Repeticiones lado izquierdo, serie {i + 1}</span><input type="number" inputMode="numeric" min={0} disabled={hecha || cuenta?.id === serie.id} value={b.izq} onChange={e => editar(serie.id, 'izq', e.target.value, serie)} /></label>
              <label><span className="fx-sr">Repeticiones lado derecho, serie {i + 1}</span><input type="number" inputMode="numeric" min={0} disabled={hecha || cuenta?.id === serie.id} value={b.der} onChange={e => editar(serie.id, 'der', e.target.value, serie)} /></label>
              <small>{serie.reps_obj || 'por lado'}</small>
            </div>
            : <label><span className="fx-sr">Repeticiones, serie {i + 1}</span><input type="number" inputMode="numeric" min={0} disabled={hecha || cuenta?.id === serie.id} value={b.reps} onChange={e => editar(serie.id, 'reps', e.target.value, serie)} /><small>{serie.reps_obj || 'Sin objetivo indicado'}</small></label>}
          <label><span className="fx-sr">Kilos, serie {i + 1}</span><input type="text" inputMode="decimal" disabled={hecha || cuenta?.id === serie.id} value={b.kg} onChange={e => editar(serie.id, 'kg', e.target.value, serie)} /><small>{serie.kg_obj !== null ? `${formatoKg(Number(serie.kg_obj))} kg` : '—'}</small></label>
          <label><span className="fx-sr">RIR (repeticiones que te quedaban), serie {i + 1}</span><input type="number" inputMode="numeric" min={0} max={10} disabled={hecha || cuenta?.id === serie.id} value={b.rir} onChange={e => editar(serie.id, 'rir', e.target.value, serie)} />{/* Si el profe pidió RPE, la pista bajo este campo (que es RIR) mostraba "RPE 8" y el
              cliente escribía 8 donde iba ~2, corrompiendo el dato que lee el profe. Se traduce
              a RIR con la equivalencia habitual (RIR ≈ 10 − RPE) y se aclara el original. */}
          <small title={serie.rir_obj == null && serie.rpe_obj != null ? `Tu profe pidió RPE ${serie.rpe_obj}` : undefined}>{serie.rir_obj != null ? `RIR ${serie.rir_obj}` : serie.rpe_obj != null ? `≈RIR ${Math.max(0, 10 - Math.round(Number(serie.rpe_obj)))}` : '—'}</small></label>
          <button disabled={!!cuenta} className={hecha ? 'fit-check fit-check-on' : 'fit-check'} aria-pressed={hecha} aria-label={hecha ? `Desmarcar serie ${i + 1}` : `Marcar serie ${i + 1} hecha`} onClick={() => marcar(serie)}>✓</button>
          {!hecha && <div className="fx-duracion-serie">
            <label>Tiempo (seg)<input type="number" inputMode="numeric" min={1} max={7200} placeholder="Ej. 30" disabled={!!cuenta} value={duraciones[serie.id] ?? segundosSerie(serie.reps_obj) ?? ''} onChange={e => setDuraciones(d => ({ ...d, [serie.id]: e.target.value }))} aria-label={`Duración en segundos, serie ${i + 1}`} /></label>
            <button type="button" className="fx-contar" disabled={!!cuenta} onClick={() => {
              const seg = Number(duraciones[serie.id] ?? segundosSerie(serie.reps_obj))
              if (!Number.isInteger(seg) || seg < 1 || seg > 7200) { setError('Ingresá un tiempo de entre 1 y 7200 segundos.'); return }
              const kg = Number(b.kg.replace(',', '.')), reps = Number(b.reps), rir = b.rir === '' ? null : Number(b.rir)
              if (!Number.isFinite(kg) || kg < 0 || kg > 2000 || !Number.isInteger(reps) || reps < 0 || reps > 1000 || (rir !== null && !(rir >= 0 && rir <= 10))) { setError('Revisá kilos, repeticiones y RIR antes de iniciar.'); return }
              setError(''); saltarDescanso(); pitido([]); setAhora(Date.now()); cuentaCompletada.current = null
              setCuenta({ id: serie.id, fin: Date.now() + seg * 1000, total: seg, paso, datos: { ...b } })
            }}>{cuenta?.id === serie.id ? 'En curso' : 'Iniciar tiempo'}</button>
          </div>}
          {TIPOS_CON_SUB.has(serie.tipo) && <div className="fx-serie-extra">
            <span className="fx-serie-extra-titulo">{serie.tipo === 'drop' ? 'Bajadas' : 'Mini-series'}</span>
            {b.sub.map((x, k) => <div key={k} className="fx-sub">
              <label><span className="fx-sr">Kilos, {serie.tipo === 'drop' ? 'bajada' : 'mini-serie'} {k + 1}</span><input type="text" inputMode="decimal" placeholder="kg" disabled={hecha} value={x.kg} onChange={e => editarSub(serie, k, 'kg', e.target.value)} /></label>
              <span aria-hidden>×</span>
              <label><span className="fx-sr">Repeticiones, {serie.tipo === 'drop' ? 'bajada' : 'mini-serie'} {k + 1}</span><input type="number" inputMode="numeric" min={0} placeholder="reps" disabled={hecha} value={x.reps} onChange={e => editarSub(serie, k, 'reps', e.target.value)} /></label>
              {!hecha && <button type="button" className="fx-icono-boton fx-sub-quitar" aria-label={`Quitar ${serie.tipo === 'drop' ? 'bajada' : 'mini-serie'} ${k + 1}`} onClick={() => quitarSub(serie, k)}>✕</button>}
            </div>)}
            {!hecha && b.sub.length < 6 && <button type="button" className="fx-contar" onClick={() => agregarSub(serie)}>+ {serie.tipo === 'drop' ? 'Bajada' : 'Mini-serie'}</button>}
            {hecha && !b.sub.length && <small>Sin {serie.tipo === 'drop' ? 'bajadas' : 'mini-series'} registradas</small>}
          </div>}
          {serie.pct_1rm ? <span className="fx-serie-zona"><ZonaChip pct={serie.pct_1rm} /></span> : null}
        </li> })}</ol>
    </div>
    {esAsistido(ej) && <p className="fx-objetivo">Cargá los kilos de ayuda: menos ayuda es progreso.{netaRef !== null ? ` Con tu peso, ${formatoKg(kgReferencia)} kg de ayuda son ${formatoKg(netaRef)} kg reales.` : ' Si tu profe carga tu peso en Evaluaciones, vas a ver la carga real.'}</p>}
    {modoBloque(bloque) === 'series' && <NotaHoy texto={notaHoy(ej.id)} onCambiar={t => ponerNotaHoy(ej.id, t)} />}

    {(ej.video_url || ej.objetivo || ej.descripcion) && <details className="fx-tecnica" open={!ult}>
      <summary>Ver técnica</summary>
      <div className="fx-media"><MediaConObjetivo url={ej.video_url} tipo={ej.video_tipo} nombre={ej.nombre} objetivo={ej.objetivo} descripcion={ej.descripcion} /></div>
    </details>}

    <fieldset className="fit-form fx-rpe-ej"><legend>¿Cuánto te costó este ejercicio? (opcional)</legend><div className="fit-rpe">{Array.from({ length: 10 }, (_, i) => i + 1).map(n =>
      <button key={n} aria-label={`${n}: ${ESFUERZO[n - 1]}`} title={ESFUERZO[n - 1]} aria-pressed={rpeEj === n} onClick={() => { vibrar(8); setReg(r => ({ ...r, fin: null, rpe_ejercicios: rpeEj === n ? r.rpe_ejercicios.filter(x => x.sesion_ejercicio_id !== ej.id) : [...r.rpe_ejercicios.filter(x => x.sesion_ejercicio_id !== ej.id), { sesion_ejercicio_id: ej.id, rpe: n }] })) }}><span aria-hidden>{CARITAS[n] || ''}</span>{n}</button>)}</div></fieldset>
    </div>)

  return <section className="fit-entreno fx-entreno">
    {ajustada ? <p role="status">Sesión ajustada por bienestar. Dejá al menos tres repeticiones en reserva en las series efectivas.</p>
      : bajo && !reg.series.length && pasos.some(p => p.bloque.tipo === 'fuerza' && p.ej.series.some((s: any) => s.tipo === 'efectiva')) && <aside className="fit-card">
        <h3>Tu check-in de hoy dio bajo</h3><p>Podés quitar una serie efectiva donde haya dos o más y dejar al menos tres repeticiones en reserva.</p>
        <button type="button" onClick={() => setReg(r => ({ ...r, ajuste: 'Una serie efectiva menos donde había dos o más, con al menos tres repeticiones en reserva.' }))}>Ajustar esta sesión</button>
      </aside>}
    <header className="fx-entreno-top">
      <button className="fx-icono-boton" onClick={onSalir} aria-label="Salir del entrenamiento (queda guardado)">←</button>
      <h1 className="fx-display">{sesion.titulo}</h1>
      <small aria-live="polite" className="fx-guardado">{envio === 'pendiente' ? '● Sin señal' : envio === 'enviando' ? 'Guardando…' : '✓ Guardado'}</small>
    </header>
    <div className="fit-progress fx-progreso" role="progressbar" aria-valuenow={prog.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso de la sesión"><span style={{ width: `${prog.pct}%` }} /></div>

    <div className="fx-bloques-cliente">{sesion.bloques.map((bl, bi) => <details key={bl.id || bi} open={bi === bloqueAbierto} className="fx-bloque-cliente">
      <summary onClick={e => { e.preventDefault(); if (bloqueAbierto === bi) setBloqueAbierto(null); else { const primero = pasos.findIndex(p => p.bloque === bl); if (primero >= 0 && bl !== bloque) ir(primero); setBloqueAbierto(bi) } }}>Bloque {bi + 1} · {ETIQUETA_BLOQUE[bl.tipo as keyof typeof ETIQUETA_BLOQUE] || bl.tipo}{bl.nombre ? ` · ${bl.nombre}` : ''}<small>{bl.ejercicios.length} ejercicios</small></summary>
      {bl.notas && <p>{bl.notas}</p>}
      <div className="fx-ejercicios-vertical">{pasos.map((p, i) => p.bloque !== bl ? null : <div key={p.ej.id || i} id={`ejercicio-${i}`} style={{ scrollMarginTop: 24 }}>
        <button className="fx-ejercicio-elegir" aria-expanded={i === paso} onClick={() => ir(i)}>
          <MiniaturaEjercicio url={p.ej.video_url} tipo={p.ej.video_tipo} nombre={p.ej.nombre} />
          <span><b>{etiquetaPaso(i)} · {p.ej.nombre}</b><small>{p.ej.series.length} series · {p.ej.series.map((r: any) => etiquetaReps(r.reps_obj)).join(' / ')} · {p.ej.series.filter((r: any) => hechas.has(r.id)).length}/{p.ej.series.length} hechas</small></span>
        </button>
        {i === paso && contenido}
      </div>)}</div>
    </details>)}</div>

    <nav className="fx-pie">
      {paso > 0 ? <button className="fx-boton fx-boton-oscuro" onClick={() => ir(paso - 1)}>← Anterior</button> : <button className="fx-boton fx-boton-oscuro" onClick={onSalir}>Salir</button>}
      {paso < pasos.length - 1 ? <button className={`fx-boton fx-boton-lleno${ejHecho ? ' fit-cta' : ''}`} onClick={() => ir(paso + 1)}>Siguiente →</button>
        : <button className="fx-boton fx-boton-lleno" disabled={!!cuenta} onClick={() => { saltarDescanso(); setCierre({ rpe: null, min: String(duracionMin(reg.inicio_at)), comentario: '' }) }}>Finalizar</button>}
    </nav>
    {(cuenta || descansoFin) && <RelojSerie key={cuenta ? `serie-${cuenta.fin}` : `descanso-${descansoId}`} titulo={cuenta ? 'Serie en curso' : 'Descanso'} detalle={cuenta ? pasos[cuenta.paso].ej.nombre : descansoTipo === 'ejercicio' ? 'Prepará el próximo ejercicio' : 'Recuperá para la próxima serie'} segundos={cuenta ? restanteCuenta : restante} total={cuenta ? cuenta.total : descansoTotal / 1000} onCancelar={cuenta ? () => setCuenta(null) : saltarDescanso} onAjustar={cuenta ? undefined : sumarDescanso}>
      {!cuenta && recordDescanso && <p className="fx-record-descanso" role="status">{recordDescanso}</p>}
      {cuenta ? <p>Al terminar, la serie se marca como hecha automáticamente.</p> : permiso === 'default' && <button onClick={() => void pedirAvisos()}>Activar avisos de descanso</button>}
    </RelojSerie>}
    {timer && <TimerBloque bloque={timer} onCerrar={() => setTimer(null)} />}
    {discos !== null && <CalculadoraDiscos userId={userId} kgInicial={discos} onCerrar={() => setDiscos(null)} />}
    {cambiar && <CambiarEjercicio sesionEjercicioId={ej.id} actual={ej.nombre} onCerrar={() => setCambiar(false)} onCambiado={() => { setCambiar(false); onRecargar?.() }} />}
  </section>
}
