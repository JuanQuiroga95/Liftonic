"use client";

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ResponsiveContainer, ComposedChart, Area, Line, XAxis, YAxis, Tooltip, ReferenceArea, CartesianGrid } from 'recharts';
import {
  ESCALAS, TIPOS_DOLOR, puntajeReadiness, semaforo, sugerencia, COLOR_SEMAFORO, nombreZona, zonaId, zonasDe, mapaDeCalor,
  IMAGEN_CUERPO, type EscalaKey, type Dolor, type Zona, type Vista, type RegistroDolor,
} from '@/lib/fit/wellness';
import { fitApi, mensajeError, todayLocal, addDays, fechaCorta, parseLocalDate, vibrar } from './api';

// Bienestar (readiness + bodychart), adaptado del Fitness de Wellness con los colores de Liftonic.

const ACENTO = '#a855f7';
const ETIQUETA_TIPO: Record<typeof TIPOS_DOLOR[number], string> = { dolor: 'Dolor', molestia: 'Molestia', rigidez: 'Rigidez' };

/** Ámbar → naranja → rojo según t (0..1). */
export const colorCalor = (t: number) => `hsl(${Math.round(46 - 46 * Math.min(1, Math.max(0, t)))} 95% ${Math.round(58 - 8 * t)}%)`;

// ─── El cuerpo ────────────────────────────────────────────────────────────────
type Calor = Record<string, { calor: number; veces: number; maxima: number }>;

export function Bodychart({ vista, onVista, modo, marcas = {}, calor = {}, seleccion, onZona, alto = 420 }: {
  vista: Vista; onVista: (v: Vista) => void; modo: 'marcar' | 'mapa';
  marcas?: Record<string, number>; calor?: Calor; seleccion?: string | null; onZona?: (z: Zona) => void; alto?: number;
}) {
  const uid = useId().replace(/:/g, '');
  const [encima, setEncima] = useState<string | null>(null);
  const zonas = zonasDe(vista);
  const nivel = (z: Zona): number | null => modo === 'marcar' ? (marcas[z.id] ? marcas[z.id] / 10 : null) : (calor[z.id] ? calor[z.id].calor : null);
  const cuantas = (v: string) => Object.keys(modo === 'marcar' ? marcas : calor).filter(k => k.startsWith(`${v}.`)).length;
  const otra = vista === 'frente' ? 'espalda' : 'frente';
  const etiqueta = (z: Zona) => {
    const info = modo === 'mapa' && calor[z.id] ? ` · ${calor[z.id].veces} ${calor[z.id].veces === 1 ? 'vez' : 'veces'}, máx. ${calor[z.id].maxima}/10` : modo === 'marcar' && marcas[z.id] ? ` · ${marcas[z.id]}/10` : '';
    return `${z.label}${info}`;
  };
  const x0 = vista === 'frente' ? 0 : 512;
  const destacada = zonas.find(z => z.id === (encima || seleccion)) || null;

  return (
    <div className="bc">
      <div className="bc-vistas" role="group" aria-label="Lado del cuerpo">
        {(['frente', 'espalda'] as const).map(v => (
          <button key={v} type="button" aria-pressed={vista === v} onClick={() => onVista(v)}>
            {v === 'frente' ? 'Frente' : 'Espalda'}
            {v === otra && cuantas(otra) > 0 && <span className="bc-badge">{cuantas(otra)}</span>}
          </button>
        ))}
      </div>
      <div key={vista} className="bc-giro bc-lienzo" style={{ height: alto, width: alto / 2 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={IMAGEN_CUERPO} alt="" aria-hidden draggable={false} className="bc-foto" style={{ left: vista === 'frente' ? 0 : '-100%' }} />
        <svg viewBox={`${x0} 0 512 1024`} className="bc-svg" role="group" aria-label={`Cuerpo de ${vista}`}>
          <defs><filter id={`bc-halo-${uid}`} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="10" /></filter></defs>
          {zonas.map(z => { const n = nivel(z); return n === null ? null : (
            <circle key={`h-${z.id}`} cx={z.forma.cx} cy={z.forma.cy} r={z.forma.r * 1.25} fill={colorCalor(n)} opacity={0.4 + n * 0.45}
              filter={`url(#bc-halo-${uid})`} className={n >= 0.7 ? 'bc-late' : undefined} pointerEvents="none" />
          ); })}
          {zonas.map(z => {
            const n = nivel(z), sel = seleccion === z.id;
            return (
              <circle key={z.id} cx={z.forma.cx} cy={z.forma.cy} r={n === null ? z.forma.r * 0.72 : z.forma.r * 0.9}
                className={`bc-zona${onZona ? ' bc-tocable' : ''}${sel ? ' bc-sel' : ''}${n === null ? ' bc-libre' : ''}`}
                fill={n === null ? 'rgba(192,132,252,0.16)' : colorCalor(n)} fillOpacity={n === null ? 1 : 0.78}
                stroke={sel ? '#fff' : n === null ? 'rgba(192,132,252,0.55)' : 'rgba(255,255,255,.75)'} strokeWidth={sel ? 3 : 1.5}
                role={onZona ? 'button' : undefined} tabIndex={onZona ? 0 : undefined} aria-label={etiqueta(z)}
                onMouseEnter={() => setEncima(z.id)} onMouseLeave={() => setEncima(null)}
                onClick={onZona ? () => onZona(z) : undefined}
                onKeyDown={onZona ? (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onZona(z); } } : undefined}>
                <title>{etiqueta(z)}</title>
              </circle>
            );
          })}
          {destacada && (() => {
            const { cx, cy, r } = destacada.forma, w = 190, arriba = cy - r > 70;
            const x = Math.min(x0 + 512 - w - 6, Math.max(x0 + 6, cx - w / 2)), y = arriba ? cy - r - 52 : cy + r + 12;
            return <g pointerEvents="none">
              <rect x={x} y={y} width={w} height={36} rx={18} fill="rgba(10,10,10,.88)" stroke="rgba(255,255,255,.18)" />
              <text x={x + w / 2} y={y + 23} textAnchor="middle" fill="#fff" style={{ fontSize: 15, fontWeight: 800 }}>{destacada.label}{nivel(destacada) !== null && modo === 'marcar' ? ` · ${marcas[destacada.id]}/10` : ''}</text>
            </g>;
          })()}
        </svg>
      </div>
      <p className="bc-pie">{vista === 'frente' ? 'De frente: tu derecha queda a la izquierda de la imagen.' : 'De espaldas: tu izquierda queda a la izquierda de la imagen.'}</p>
    </div>
  );
}

// ─── Anillo del puntaje ───────────────────────────────────────────────────────
export function AnilloReadiness({ puntaje, chico = false }: { puntaje: number; chico?: boolean }) {
  const [mostrado, setMostrado] = useState(chico ? puntaje : 0);
  const anterior = useRef(chico ? puntaje : 0);
  useEffect(() => {
    const desde = anterior.current, t0 = performance.now(), dur = chico ? 250 : 900;
    let raf = 0;
    const paso = (t: number) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      setMostrado(Math.round(desde + (puntaje - desde) * e));
      if (k < 1) raf = requestAnimationFrame(paso); else anterior.current = puntaje;
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [puntaje, chico]);
  const color = COLOR_SEMAFORO[semaforo(mostrado)];
  return (
    <div className={`ck-anillo${chico ? ' ck-anillo-chico' : ''}`} style={{ ['--p' as any]: mostrado, ['--c' as any]: color }} role="img" aria-label={`Readiness ${puntaje} de 100`}>
      <span>{mostrado}</span>
    </div>
  );
}

// ─── Check-in del alumno ──────────────────────────────────────────────────────
type Respuestas = Partial<Record<EscalaKey, number>>;

export function Checkin() {
  const hoy = todayLocal();
  const [estado, setEstado] = useState<'cargando' | 'oculto' | 'form' | 'hecho' | 'cerrado'>('cargando');
  const [r, setR] = useState<Respuestas>({});
  const [historialCiclo, setHistorialCiclo] = useState<{ fecha: string; ciclo: string; puntaje: number }[]>([])
  const [ciclo, setCiclo] = useState('');
  const [duele, setDuele] = useState<boolean | null>(null);
  const [dolores, setDolores] = useState<Dolor[]>([]);
  const [vista, setVista] = useState<Vista>('frente');
  const [editando, setEditando] = useState<string | null>(null);
  const [nota, setNota] = useState('');
  const [resultado, setResultado] = useState<{ puntaje: number; titulo: string; texto: string } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fitApi(`checkin?fecha=${hoy}`).then(d => {
      setHistorialCiclo((d.checkins || []).filter((k: { ciclo?: string }) => !!k.ciclo))
      if (d.checkin) {
        const k = d.checkin;
        setR({ sueno: k.sueno, energia: k.energia, estres: k.estres, animo: k.animo });
        setCiclo(k.ciclo || '');
        setDolores(k.dolores || []); setDuele((k.dolores || []).length > 0); setNota(k.nota || '');
        setResultado({ puntaje: k.puntaje, ...sugerencia(k.puntaje, k.dolores || []) }); setEstado('hecho');
      } else setEstado('cerrado');
    }).catch(() => setEstado('oculto'));
  }, [hoy]);

  const completo = ESCALAS.every(e => r[e.key]) && duele !== null && (!duele || dolores.length > 0);
  const vivo = ESCALAS.every(e => r[e.key]) ? puntajeReadiness({ ...(r as Required<Respuestas>), dolores: duele ? dolores : [] }) : null;
  const marcas = Object.fromEntries(dolores.map(d => [zonaId(d), d.intensidad]));
  const actual = editando ? dolores.find(d => zonaId(d) === editando) : null;

  function tocarZona(z: Zona) {
    vibrar(8);
    if (dolores.some(d => zonaId(d) === z.id)) { setEditando(z.id); return; }
    setDolores(ds => [...ds, { vista: z.vista, zona: z.zona, lado: z.lado, intensidad: 4, tipo: 'molestia' }]);
    setEditando(z.id);
  }
  const cambiarDolor = (c: Partial<Dolor>) => setDolores(ds => ds.map(d => zonaId(d) === editando ? { ...d, ...c } : d));

  async function guardar() {
    if (!completo || guardando) return;
    setGuardando(true); setError('');
    try {
      const d = await fitApi('checkin', 'POST', { fecha: hoy, ...r, nota, ciclo: ciclo || null, dolores: duele ? dolores : [] });
      window.dispatchEvent(new Event('liftonic-checkin'));
      vibrar([10, 40, 10]);
      setHistorialCiclo(prev => [...prev.filter(k => k.fecha !== hoy), ...(ciclo ? [{fecha:hoy,ciclo,puntaje:d.puntaje}] : [])])
      setResultado({ puntaje: d.puntaje, ...d.sugerencia }); setEstado('hecho'); setEditando(null);
    } catch (e) { setError(mensajeError(e)); } finally { setGuardando(false); }
  }

  const cicloReciente = historialCiclo.length > 0 && <details className="ck-escala">
    <summary>Mi ciclo y bienestar · últimos 30 días</summary>
    <ul>{historialCiclo.map(k => <li key={k.fecha}>{k.fecha.split('-').reverse().join('/')} · {k.ciclo} · bienestar {k.puntaje}/100</li>)}</ul>
  </details>
  if (estado === 'cargando' || estado === 'oculto') return null;

  if (estado === 'cerrado') {
    return (
      <button type="button" className="ck-invitacion" onClick={() => setEstado('form')}>
        <span className="ck-invitacion-icono">🧘</span>
        <span><strong>¿Cómo llegás hoy?</strong><small>Check-in de 10 segundos para tu profe</small></span>
        <span className="ck-invitacion-cta">Empezar</span>
      </button>
    );
  }

  if (estado === 'hecho' && resultado) {
    const sem = semaforo(resultado.puntaje);
    const zonas = (duele ? dolores : []).map(d => nombreZona(d.zona, d.lado));
    return (
      <section className={`fx-card ck ck-hecho ck-${sem}`} aria-live="polite">
        <AnilloReadiness puntaje={resultado.puntaje} />
        <div className="ck-hecho-texto">
          <p className="fx-eyebrow">Readiness de hoy</p>
          <h3>{resultado.titulo}</h3>
          <p>{resultado.texto}</p>{cicloReciente}
          {zonas.length > 0 && <p className="fx-nota">Marcaste: {zonas.join(', ')}. Tu profe lo ve en tu ficha.</p>}
          <button type="button" className="ck-rehacer" onClick={() => setEstado('form')}>Cambiar respuestas</button>
        </div>
      </section>
    );
  }

  return (
    <section className="fx-card ck" aria-labelledby="ck-titulo">
      <div className="ck-cabecera">
        <div><p className="fx-eyebrow">Check-in · 10 segundos</p><h3 id="ck-titulo">¿Cómo llegás hoy?</h3></div>
        {vivo !== null && <AnilloReadiness puntaje={vivo} chico />}
      </div>
      {ESCALAS.map(e => (
        <fieldset key={e.key} className="ck-escala">
          <legend>{e.pregunta}</legend>
          <div className="ck-caras" role="radiogroup" aria-label={e.label}>
            {e.caras.map((cara, i) => (
              <button key={i} type="button" role="radio" aria-checked={r[e.key] === i + 1} aria-label={`${i + 1} de 5`}
                className={r[e.key] === i + 1 ? 'ck-on' : undefined} onClick={() => { vibrar(6); setR(v => ({ ...v, [e.key]: i + 1 })); }}>{cara}</button>
            ))}
          </div>
          <div className="ck-extremos"><span>{e.extremos[0]}</span><span>{e.extremos[1]}</span></div>
        </fieldset>
      ))}
      <fieldset className="ck-escala">
        <legend>¿Te duele o molesta algo?</legend>
        <div className="ck-sino">
          <button type="button" aria-pressed={duele === false} onClick={() => { setDuele(false); setEditando(null); }}>No, nada</button>
          <button type="button" aria-pressed={duele === true} onClick={() => setDuele(true)}>Sí, marcarlo</button>
        </div>
      </fieldset>
      <label>Ciclo menstrual (opcional, solo visible para vos)
        <select value={ciclo} onChange={e => setCiclo(e.target.value)}>
          <option value="">Sin registrar</option><option value="menstruación">Menstruación</option>
          <option value="manchado">Manchado</option><option value="sin sangrado">Sin sangrado</option>
        </select></label>
      {duele && (
        <div className="ck-cuerpo">
          <Bodychart vista={vista} onVista={setVista} modo="marcar" marcas={marcas} seleccion={editando} onZona={tocarZona} alto={380} />
          <div className="ck-cuerpo-detalle">
            {!dolores.length && <p className="fx-nota">Tocá en el dibujo dónde te duele. Podés marcar varias zonas.</p>}
            {actual ? (
              <div className="ck-zona">
                <strong>{nombreZona(actual.zona, actual.lado)}</strong>
                <label className="ck-intensidad">Intensidad <b style={{ color: colorCalor(actual.intensidad / 10) }}>{actual.intensidad}/10</b>
                  <input type="range" min={1} max={10} value={actual.intensidad} onChange={ev => cambiarDolor({ intensidad: Number(ev.target.value) })} />
                </label>
                <div className="ck-tipos">{TIPOS_DOLOR.map(t => <button key={t} type="button" aria-pressed={actual.tipo === t} onClick={() => cambiarDolor({ tipo: t })}>{ETIQUETA_TIPO[t]}</button>)}</div>
                <div className="fx-acciones">
                  <button type="button" className="btn-ghost" onClick={() => setEditando(null)}>Listo</button>
                  <button type="button" className="btn-danger" onClick={() => { setDolores(ds => ds.filter(d => zonaId(d) !== editando)); setEditando(null); }}>Quitar</button>
                </div>
              </div>
            ) : dolores.length > 0 && (
              <ul className="ck-lista">{dolores.map(d => (
                <li key={zonaId(d)}><button type="button" onClick={() => { setVista(d.vista); setEditando(zonaId(d)); }}>
                  <span className="ck-punto" style={{ background: colorCalor(d.intensidad / 10) }} />{nombreZona(d.zona, d.lado)} · {d.intensidad}/10 · {ETIQUETA_TIPO[d.tipo].toLowerCase()}
                </button></li>
              ))}</ul>
            )}
          </div>
        </div>
      )}
      <label className="fx-campo">Nota para tu profe (opcional)
        <input value={nota} maxLength={500} onChange={e => setNota(e.target.value)} placeholder="Ej.: dormí poco por el trabajo" />
      </label>
      {error && <p role="alert" className="fx-error">{error}</p>}
      <button className="fx-cta" disabled={!completo || guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Listo, ver mi readiness'}</button>
    </section>
  );
}

// ─── Ficha de bienestar para el profe ─────────────────────────────────────────
const VENTANAS = [7, 14, 30] as const;
const LECTURA = { verde: 'Llega bien', amarillo: 'Llega con algo de desgaste', rojo: 'Llega cargado: conviene bajar la intensidad' } as const;

export function BienestarProfe({ studentId }: { studentId: string }) {
  const hoy = todayLocal();
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState('');
  const [vista, setVista] = useState<Vista>('frente');
  const [ventana, setVentana] = useState<number>(14);
  const [hasta, setHasta] = useState(hoy);
  const [reproduciendo, setReproduciendo] = useState(false);
  const [componentes, setComponentes] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { fitApi(`checkin?student_id=${studentId}&hoy=${hoy}`).then(setD).catch(e => setError(mensajeError(e))); }, [studentId, hoy]);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const dolores: RegistroDolor[] = useMemo(() => d?.dolores || [], [d]);
  const primero = dolores[0]?.fecha || addDays(hoy, -30);
  const diasLinea = Math.max(1, Math.round((parseLocalDate(hoy).getTime() - parseLocalDate(primero).getTime()) / 86400000));
  const offset = Math.round((parseLocalDate(hoy).getTime() - parseLocalDate(hasta).getTime()) / 86400000);
  const calor = useMemo(() => mapaDeCalor(dolores, addDays(hasta, -ventana + 1), hasta), [dolores, hasta, ventana]);
  const zonasVentana = Object.entries(calor).sort((a, b) => b[1].calor - a[1].calor);

  function parar() { if (timer.current) clearInterval(timer.current); timer.current = null; setReproduciendo(false); }
  function reproducir() {
    if (reproduciendo) { parar(); return; }
    let f = primero;
    setHasta(f); setReproduciendo(true);
    timer.current = setInterval(() => {
      f = addDays(f, 1);
      if (f > hoy) { parar(); setHasta(hoy); return; }
      setHasta(f);
    }, Math.max(60, Math.min(220, 9000 / diasLinea)));
  }

  if (error) return <p role="alert" className="fx-error">{error}</p>;
  if (!d) return <p className="fx-nota">Cargando bienestar…</p>;

  const checkins: any[] = d.checkins || [];
  const ultimo = checkins[checkins.length - 1];
  const prom = (xs: any[]) => xs.length ? Math.round(xs.reduce((s, k) => s + k.puntaje, 0) / xs.length) : null;
  const semana = prom(checkins.filter(k => k.fecha > addDays(hoy, -7)));
  const anterior = prom(checkins.filter(k => k.fecha <= addDays(hoy, -7) && k.fecha > addDays(hoy, -14)));
  const serie = checkins.map(k => ({ fecha: fechaCorta(k.fecha), puntaje: k.puntaje, sueno: k.sueno * 20, energia: k.energia * 20, estres: (6 - k.estres) * 20, animo: k.animo * 20 }));

  return (
    <div className="fx-stack">
      <section className="fx-card bp-hoy">
        {ultimo ? <AnilloReadiness puntaje={ultimo.puntaje} /> : <div className="ck-anillo ck-vacio"><span>—</span></div>}
        <div>
          <p className="fx-eyebrow">{ultimo ? (ultimo.fecha === hoy ? 'Check-in de hoy' : `Último check-in · ${fechaCorta(ultimo.fecha)}`) : 'Sin check-ins todavía'}</p>
          <h3>{ultimo ? LECTURA[semaforo(ultimo.puntaje)] : 'Todavía no hizo su check-in'}</h3>
          {ultimo && <p className="bp-escalas">😴 Sueño {ultimo.sueno}/5 · ⚡ Energía {ultimo.energia}/5 · 🤯 Estrés {ultimo.estres}/5 · 🙂 Ánimo {ultimo.animo}/5{ultimo.nota ? ` · “${ultimo.nota}”` : ''}</p>}
          <div className="bp-kpis">
            <div><strong>{semana ?? '—'}</strong><span>Promedio 7 días</span></div>
            <div><strong className={semana !== null && anterior !== null ? (semana - anterior >= 0 ? 'fx-sube' : 'fx-baja') : ''}>{semana !== null && anterior !== null ? `${semana - anterior >= 0 ? '+' : ''}${semana - anterior}` : '—'}</strong><span>vs. semana anterior</span></div>
            <div><strong>{checkins.filter(k => k.fecha > addDays(hoy, -7)).length}/7</strong><span>Días con check-in</span></div>
          </div>
        </div>
      </section>

      {d.alertas?.length > 0 && (
        <section className="fx-card bp-alertas" aria-label="Alertas de dolor">
          {d.alertas.map((a: any) => (
            <div key={a.id} className="bp-alerta"><span className="ck-punto bp-late" style={{ background: colorCalor(a.maxima / 10) }} />
              <div><strong>{a.label}</strong><small>{a.motivo} · último {fechaCorta(a.ultima)}</small></div></div>
          ))}
        </section>
      )}

      <section className="fx-card">
        <div className="fx-fila-titulo"><h3>Readiness en el tiempo</h3>
          <label className="fx-toggle"><input type="checkbox" checked={componentes} onChange={e => setComponentes(e.target.checked)} /> Ver sueño, energía, estrés y ánimo</label></div>
        {serie.length < 2 ? <p className="fx-nota">Con dos check-ins o más aparece la tendencia.</p> : (
          <div className="fx-chart" role="img" aria-label={`Readiness de los últimos ${serie.length} check-ins`}>
            <ResponsiveContainer width="100%" height={230}>
              <ComposedChart data={serie} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs><linearGradient id="bp-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={ACENTO} stopOpacity={0.45} /><stop offset="1" stopColor={ACENTO} stopOpacity={0} /></linearGradient></defs>
                <ReferenceArea y1={0} y2={50} fill="#ef4444" fillOpacity={0.06} />
                <ReferenceArea y1={50} y2={75} fill="#f59e0b" fillOpacity={0.05} />
                <ReferenceArea y1={75} y2={100} fill="#22c55e" fillOpacity={0.06} />
                <CartesianGrid vertical={false} stroke="#2a2a2a" />
                <XAxis dataKey="fecha" stroke="#8a8a8a" fontSize={11} tickLine={false} axisLine={false} minTickGap={18} />
                <YAxis domain={[0, 100]} stroke="#8a8a8a" fontSize={11} tickLine={false} axisLine={false} width={40} />
                <Tooltip contentStyle={{ background: '#1b1b1b', border: '1px solid #2a2a2a', borderRadius: 10 }} formatter={(v: any, n: any) => [n === 'Readiness' ? v : `${Math.round(Number(v) / 20)}/5`, n]} />
                <Area dataKey="puntaje" name="Readiness" type="monotone" stroke={ACENTO} strokeWidth={2.5} fill="url(#bp-area)" dot={{ r: 3, fill: ACENTO }} />
                {componentes && <>
                  <Line dataKey="sueno" name="Sueño" stroke="#60a5fa" dot={false} strokeWidth={1.5} />
                  <Line dataKey="energia" name="Energía" stroke="#22c55e" dot={false} strokeWidth={1.5} />
                  <Line dataKey="estres" name="Estrés (invertido)" stroke="#e879f9" dot={false} strokeWidth={1.5} />
                  <Line dataKey="animo" name="Ánimo" stroke="#fbbf24" dot={false} strokeWidth={1.5} />
                </>}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <section className="fx-card">
        <div className="fx-fila-titulo"><h3>Mapa de molestias</h3>
          <div className="fx-segmento" role="group" aria-label="Ventana de días">{VENTANAS.map(v => <button key={v} type="button" aria-pressed={ventana === v} onClick={() => setVentana(v)}>{v} días</button>)}</div></div>
        {!dolores.length ? <p className="fx-nota">No marcó molestias en los últimos 4 meses.</p> : (
          <div className="bp-mapa-cuerpo">
            <Bodychart vista={vista} onVista={setVista} modo="mapa" calor={calor} alto={360} />
            <div className="bp-mapa-lado">
              <div className="bp-linea">
                <button type="button" className="bp-play" onClick={reproducir} aria-label={reproduciendo ? 'Pausar' : 'Reproducir la evolución'}>{reproduciendo ? '❚❚' : '▶'}</button>
                <input type="range" min={0} max={diasLinea} value={diasLinea - offset} aria-label="Fecha del mapa"
                  onChange={e => { parar(); setHasta(addDays(primero, Number(e.target.value))); }} />
                <span>{fechaCorta(addDays(hasta, -ventana + 1))} – {fechaCorta(hasta)}</span>
              </div>
              {zonasVentana.length ? (
                <ul className="bp-zonas">{zonasVentana.map(([id, z]) => {
                  const [v, zona, lado] = id.split('.');
                  return <li key={id}><span className="ck-punto" style={{ background: colorCalor(z.calor) }} />
                    <span>{nombreZona(zona, (lado || null) as any)}{v === 'espalda' ? ' · espalda' : ''}</span>
                    <small>{z.veces} {z.veces === 1 ? 'vez' : 'veces'} · máx. {z.maxima}/10</small></li>;
                })}</ul>
              ) : <p className="fx-nota">Sin molestias en esos días.</p>}
              <div className="bp-escala" aria-hidden><span>Leve</span><i /><span>Fuerte</span></div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

/** Puntito del semáforo para las tarjetas de la lista de alumnos. */
export function SemaforoChip({ puntaje, fecha, alertas }: { puntaje: number; fecha: string; alertas: number }) {
  const sem = semaforo(puntaje);
  const hoy = todayLocal();
  return (
    <span className={`fx-semaforo fx-semaforo-${sem}`} title={`Readiness ${puntaje} · ${fecha === hoy ? 'hoy' : fechaCorta(fecha)}`}>
      <i style={{ background: COLOR_SEMAFORO[sem] }} />
      {puntaje}{fecha === hoy ? ' hoy' : ` · ${fechaCorta(fecha)}`}{alertas > 0 && ` · ⚠️ ${alertas}`}
    </span>
  );
}
