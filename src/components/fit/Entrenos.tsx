"use client";

import { useEffect, useMemo, useState } from 'react';
import type { ExtraSerie } from '@/lib/fitness/seriesExtra';
import { TrainingFeatures } from './TrainingFeatures';
import { ChevronLeft, ChevronRight, Dumbbell, Search } from 'lucide-react';
import { semaforo, COLOR_SEMAFORO } from '@/lib/fit/wellness';
import { fitApi, mensajeError, todayLocal, fechaLarga, fechaCorta, formatKg } from './api';

// Calendario mensual e historial de entrenamientos (alumno y profe).

export type SetLog = { reps: string; weight: number | null; rpe: number | null; done: boolean; type?: string; extra?: ExtraSerie };
export type ExerciseLog = { original?: string; nota?: string; fija?: string; assisted?: boolean; pesoCorporal?: number | null; name: string; exercise_id?: string; sets?: SetLog[]; weight?: number | null };
export type WorkoutLog = { id: string; performed_on: string; day_name: string; routine_title: string; week_number?: number; exercises: ExerciseLog[]; comment?: string | null; legacy?: boolean };

/** Lo último que hizo en cada ejercicio (por id del ejercicio y por nombre), para mostrar "la última vez". */
export function ultimaVez(logs: WorkoutLog[]): Record<string, { fecha: string; sets: SetLog[] }> {
  const out: Record<string, { fecha: string; sets: SetLog[] }> = {};
  // Los logs vienen del más nuevo al más viejo: el primero que aparece es el último
  for (const log of logs) {
    for (const ex of log.exercises || []) {
      const sets = (ex.sets || []).filter(s => s.done && s.weight !== null);
      if (!sets.length) continue;
      for (const k of [ex.exercise_id, ex.name].filter(Boolean) as string[]) if (!out[k]) out[k] = { fecha: log.performed_on, sets };
    }
  }
  return out;
}

/** Fila "legacy" de /api/fit/history: días guardados antes del historial detallado (solo peso máximo). */
export type LegacyDay = { day_id: string; day_name: string; week_number: number; routine_id: string; routine_title: string; approx_date: string; exercises: { exercise_id: string; name: string; weight: number | null }[] };

/** Lo que movió en un ejercicio una semana anterior: series hechas o, si es un día viejo, el peso máximo. */
export type CargaPrevia = { semana: number | null; fecha: string; sets: SetLog[]; maxKg: number | null; otraRutina: boolean };

type Candidato = CargaPrevia & { routineId?: string; dayName: string; exerciseId?: string; name: string };

/**
 * Arma una función que, para un ejercicio de la semana N de una rutina, devuelve lo último que movió
 * antes de esa semana: la semana anterior más cercana en que lo hizo (prefiere el mismo día) y, si en
 * esta rutina no lo hizo nunca antes (p. ej. semana 1), lo último que hizo en otra rutina.
 */
export function cargasPrevias(logs: WorkoutLog[], legacy: LegacyDay[] = []) {
  const candidatos: Candidato[] = [];
  for (const log of logs as (WorkoutLog & { routine_id?: string })[]) {
    for (const ex of log.exercises || []) {
      const sets = (ex.sets || []).filter(s => s.done && s.weight != null && s.weight > 0);
      if (!sets.length) continue;
      candidatos.push({
        semana: log.week_number ?? null, fecha: log.performed_on, sets, maxKg: Math.max(...sets.map(s => s.weight!)), otraRutina: false,
        routineId: log.routine_id, dayName: log.day_name, exerciseId: ex.exercise_id, name: ex.name,
      });
    }
  }
  for (const d of legacy) {
    for (const ex of d.exercises || []) {
      const kg = Number(ex.weight);
      if (!(kg > 0)) continue;
      candidatos.push({
        semana: d.week_number ?? null, fecha: d.approx_date, sets: [], maxKg: kg, otraRutina: false,
        routineId: d.routine_id, dayName: d.day_name, exerciseId: ex.exercise_id, name: ex.name,
      });
    }
  }
  const mismo = (c: Candidato, exerciseId?: string, name?: string) =>
    (exerciseId && c.exerciseId ? String(c.exerciseId) === String(exerciseId) : false) || (!!name && c.name === name);
  const limpiar = ({ semana, fecha, sets, maxKg, otraRutina }: Candidato): CargaPrevia => ({ semana, fecha, sets, maxKg, otraRutina });

  return (o: { routineId?: string; weekNumber?: number; dayName?: string; exerciseId?: string; name?: string }): CargaPrevia | null => {
    const delEjercicio = candidatos.filter(c => mismo(c, o.exerciseId, o.name));
    if (!delEjercicio.length) return null;
    const semana = Number(o.weekNumber);
    if (o.routineId && Number.isFinite(semana)) {
      const previas = delEjercicio
        .filter(c => String(c.routineId) === String(o.routineId) && c.semana != null && c.semana < semana)
        .sort((a, b) =>
          (b.semana! - a.semana!)
          || (Number(b.dayName === o.dayName) - Number(a.dayName === o.dayName))
          || b.fecha.localeCompare(a.fecha));
      if (previas.length) return limpiar(previas[0]);
    }
    // Nunca lo hizo antes en esta rutina: lo último que movió en otra
    const otra = delEjercicio
      .filter(c => !o.routineId || String(c.routineId) !== String(o.routineId))
      .sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
    return otra ? { ...limpiar(otra), otraRutina: true } : null;
  };
}

/** "60 kg × 10 · 10 · 8" si todas las series tienen el mismo peso; si no, "60×10 · 62,5×8 kg". */
export function resumenCarga(c: CargaPrevia): string {
  if (!c.sets.length) return c.maxKg != null ? `${formatKg(c.maxKg)} kg (máx.)` : '';
  const pesos = new Set(c.sets.map(s => s.weight));
  const reps = c.sets.map(s => s.reps || '?');
  if (pesos.size === 1) return `${formatKg(c.sets[0].weight!)} kg × ${reps.join(' · ')}`;
  return `${c.sets.map(s => `${formatKg(s.weight!)}×${s.reps || '?'}`).join(' · ')} kg`;
}

/** Etiqueta de la carga previa: "Semana 2 · 5 dic" o "Última vez · 5 dic" (si fue en otra rutina). */
export function etiquetaCarga(c: CargaPrevia): string {
  const cuando = c.fecha ? ` · ${fechaCorta(c.fecha)}` : '';
  return c.otraRutina || c.semana == null ? `Última vez${cuando}` : `Semana ${c.semana}${cuando}`;
}

/** Línea compacta con la carga previa, para mostrar debajo del nombre del ejercicio. */
export function CargaPreviaTag({ carga }: { carga: CargaPrevia | null }) {
  if (!carga) return null;
  return (
    <span className="wk-prev" title="Lo que hizo la vez anterior en este ejercicio">
      <span>{etiquetaCarga(carga)}:</span> <b>{resumenCarga(carga)}</b>
    </span>
  );
}

/** El detalle de una sesión: ejercicio por ejercicio, cada serie con reps, kg y RPE. */
export function WorkoutDetail({ log }: { log: WorkoutLog }) {
  return (
    <div className="wl-detalle">
      {(log.exercises || []).map((ex, i) => (
        <div key={i} className="wl-ej">
          <div className="wl-ej-head"><span className="wl-ej-num">{i + 1}</span><strong>{ex.name}</strong></div>
          {ex.original && <p>Reemplazó a {ex.original} por hoy.</p>}
          {ex.fija && <p>Nota fija · {ex.fija}</p>}{ex.nota && <p>Nota de la sesión · {ex.nota}</p>}
          {log.legacy || !ex.sets?.length ? (
            <p className="wl-legacy">{ex.weight != null ? `Peso máximo: ${formatKg(Number(ex.weight))} kg` : 'Sin datos'}</p>
          ) : (
            <table className="wl-sets">
              <thead><tr><th>Serie</th><th>Reps</th><th>Peso</th><th>RPE</th></tr></thead>
              <tbody>
                {ex.sets.map((s, j) => (
                  <tr key={j} className={s.done ? '' : 'is-skip'}>
                    <td>{j + 1}{s.type && s.type !== 'Normal' ? <em className="wl-tipo">{s.type}</em> : null}</td>
                    <td>{s.extra?.lados ? `Izq. ${s.extra.lados.izq} · Der. ${s.extra.lados.der}` : s.reps || '—'}
                    {s.extra?.sub?.map((v,i)=><small key={i}> · {v.kg} kg × {v.reps}</small>)}</td>
                    <td><strong>{s.weight != null && s.weight > 0 ? `${formatKg(s.weight)} kg` : '—'}</strong>{s.extra?.mancuerna ? ' c/u' : ''}{ex.assisted && s.weight!=null ? ` ayuda${ex.pesoCorporal!=null ? ' · '+formatKg(Math.max(0,ex.pesoCorporal-s.weight))+' kg netos' : ''}` : ''}</td>
                    <td>{s.rpe ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}
      {log.comment && <p className="fx-nota">💬 {log.comment}</p>}
      {log.legacy && <p className="fx-nota">Entreno guardado antes del historial detallado: solo quedó el peso máximo de cada ejercicio.</p>}
    </div>
  );
}

/** Lista de todas las sesiones guardadas, con buscador por ejercicio. */
export function HistorialEntrenos({ studentId }: { studentId?: string }) {
  const [data, setData] = useState<{ logs: WorkoutLog[]; legacy: any[] } | null>(null);
  const [error, setError] = useState('');
  const [abierto, setAbierto] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');

  useEffect(() => {
    fitApi(`history${studentId ? `?student_id=${studentId}` : ''}`).then(setData).catch(e => setError(mensajeError(e)));
  }, [studentId]);

  const sesiones: WorkoutLog[] = useMemo(() => {
    if (!data) return [];
    const legacy = data.legacy.map(l => ({ id: l.day_id, performed_on: l.approx_date, day_name: l.day_name, routine_title: l.routine_title, week_number: l.week_number, exercises: l.exercises, legacy: true }));
    return [...data.logs, ...legacy].sort((a, b) => b.performed_on.localeCompare(a.performed_on));
  }, [data]);

  const filtro = busqueda.trim().toLowerCase();
  const visibles = filtro ? sesiones.filter(s => s.exercises.some(e => e.name.toLowerCase().includes(filtro))) : sesiones;

  // Evolución del ejercicio buscado: el peso más alto de cada sesión
  const evolucion = filtro ? visibles.flatMap(s => s.exercises.filter(e => e.name.toLowerCase().includes(filtro)).map(e => {
    const pesos = (e.sets || []).filter(x => x.done && x.weight).map(x => x.weight as number);
    const max = pesos.length ? Math.max(...pesos) : e.weight != null ? Number(e.weight) : null;
    return { fecha: s.performed_on, max };
  })).filter(x => x.max !== null) : [];

  if (error) return <p role="alert" className="fx-error">{error}</p>;
  if (!data) return <p className="fx-nota">Cargando historial…</p>;

  return (
    <div className="fx-stack">
      <TrainingFeatures section="progress" studentId={studentId} />
      <div className="fx-buscador">
        <Search size={16} />
        <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar un ejercicio (ej.: sentadilla)" aria-label="Buscar ejercicio" />
      </div>

      {evolucion.length > 0 && (
        <div className="fx-card wl-evolucion">
          <p className="fx-eyebrow">Pesos usados en «{busqueda.trim()}»</p>
          <div className="wl-evol-lista">
            {evolucion.slice(0, 12).map((x, i) => (
              <div key={i}><strong>{formatKg(x.max!)} kg</strong><span>{fechaCorta(x.fecha)}</span></div>
            ))}
          </div>
        </div>
      )}

      {!visibles.length ? (
        <div className="fx-vacio">
          <Dumbbell size={32} />
          <p>{filtro ? 'No hay sesiones con ese ejercicio.' : 'Todavía no hay entrenamientos guardados. Al tocar «Terminar entrenamiento» quedan acá con todas las series y pesos.'}</p>
        </div>
      ) : (
        <ul className="wl-lista">
          {visibles.map(s => {
            const [dia, ...resto] = fechaCorta(s.performed_on).split(' ');
            return (
              <li key={s.id} className={`wl-item${abierto === s.id ? ' is-open' : ''}`}>
                <button type="button" className="wl-head" onClick={() => setAbierto(abierto === s.id ? null : s.id)} aria-expanded={abierto === s.id}>
                  <span className="wl-fecha"><strong>{dia}</strong><small>{resto.join(' ')}</small></span>
                  <span className="wl-titulo">
                    <strong>{s.day_name}</strong>
                    <small>{s.routine_title}{s.week_number ? ` · Semana ${s.week_number}` : ''}{s.legacy ? ' · fecha aproximada' : ''}</small>
                  </span>
                  <span className="wl-cuenta">{s.exercises.length} ej.</span>
                  <ChevronRight size={18} className="wl-chev" />
                </button>
                {abierto === s.id && <WorkoutDetail log={s} />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ─── Calendario mensual ───────────────────────────────────────────────────────
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Calendario del mes: entrenos hechos, días planificados, readiness, hábitos y calorías. */
export function CalendarioFit({ studentId, onEntrenar }: { studentId?: string; onEntrenar?: (id: number) => void }) {
  const hoy = todayLocal();
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [dias, setDias] = useState<Record<string, any>>({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [seleccion, setSeleccion] = useState<string>(hoy);
  const [guardando, setGuardando] = useState(false);
  const esAlumno = !studentId;

  useEffect(() => {
    let activo = true;
    setCargando(true);
    fitApi(`calendar?month=${mes}${studentId ? `&student_id=${studentId}` : ''}`)
      .then(d => { if (activo) { setDias(d.days); setError(''); } })
      .catch(e => { if (activo) setError(mensajeError(e)); })
      .finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, [mes, studentId]);

  const [y, m] = mes.split('-').map(Number);
  const cambiarMes = (delta: number) => {
    const d = new Date(y, m - 1 + delta, 1);
    setMes(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };
  const diasMes = new Date(y, m, 0).getDate();
  const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7; // la semana arranca en lunes
  const celdas: (string | null)[] = [...Array(offset).fill(null), ...Array.from({ length: diasMes }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`)];
  const entrenados = Object.values(dias).filter((d: any) => d.workouts?.length).length;
  const planificados = Object.values(dias).filter((d: any) => d.planned).length;
  const sel = dias[seleccion];

  async function togglePlan(fecha: string) {
    if (!esAlumno || guardando) return;
    const planned = !!dias[fecha]?.planned;
    setGuardando(true);
    try {
      const res = await fetch('/api/alumno/calendar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: fecha, action: planned ? 'remove' : 'add' }),
      });
      if (res.ok) setDias(ds => ({ ...ds, [fecha]: { workouts: [], checkin: null, habits: null, kcal: null, ...ds[fecha], planned: !planned } }));
    } finally { setGuardando(false); }
  }

  return (
    <div className="fx-stack"><TrainingFeatures section="pauses" studentId={studentId}/>
      <section className="fx-card cal">
        <div className="cal-head">
          <button type="button" className="cal-nav" onClick={() => cambiarMes(-1)} aria-label="Mes anterior"><ChevronLeft size={18} /></button>
          <div className="cal-titulo">
            <h3>{MESES[m - 1]} {y}</h3>
            <small>{entrenados} {entrenados === 1 ? 'día entrenado' : 'días entrenados'}{planificados ? ` · ${planificados} planificados` : ''}</small>
          </div>
          <button type="button" className="cal-nav" onClick={() => cambiarMes(1)} aria-label="Mes siguiente"><ChevronRight size={18} /></button>
        </div>
        {error && <p role="alert" className="fx-error">{error}</p>}
        <div className={`cal-grid${cargando ? ' is-loading' : ''}`}>
          {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(d => <span key={d} className="cal-dow">{d}</span>)}
          {celdas.map((f, i) => {
            if (!f) return <span key={`v${i}`} />;
            const d = dias[f];
            const entreno = d?.workouts?.length > 0;
            const clases = ['cal-dia', entreno && 'is-done', d?.planned && !entreno && 'is-planned', f === hoy && 'is-today', f === seleccion && 'is-sel'].filter(Boolean).join(' ');
            return (
              <button key={f} type="button" className={clases} onClick={() => setSeleccion(f)} aria-pressed={f === seleccion}
                aria-label={`${fechaLarga(f)}${entreno ? ', entrenado' : d?.planned ? ', planificado' : ''}`}>
                <span>{Number(f.slice(8))}</span>
                <span className="cal-puntos">
                  {d?.checkin && <i style={{ background: COLOR_SEMAFORO[semaforo(d.checkin.puntaje)] }} />}
                  {d?.kcal != null && <i className="cal-punto-nutri" />}
                </span>
              </button>
            );
          })}
        </div>
        <div className="cal-leyenda">
          <span><i className="cal-l-done" /> Entrenado</span>
          <span><i className="cal-l-plan" /> Planificado</span>
          <span><i style={{ background: '#22c55e' }} /> Readiness</span>
          <span><i className="cal-punto-nutri" /> Comidas</span>
        </div>
      </section>

      <section className="fx-card cal-detalle" aria-live="polite">
        <p className="fx-eyebrow">{seleccion === hoy ? 'Hoy' : 'Día seleccionado'}</p>
        <h3 className="cal-detalle-fecha">{fechaLarga(seleccion)}</h3>
        <div className="cal-chips">
          {sel?.checkin && <span className="fx-chip"><i style={{ background: COLOR_SEMAFORO[semaforo(sel.checkin.puntaje)] }} /> Readiness {sel.checkin.puntaje}{sel.checkin.dolores ? ` · ${sel.checkin.dolores} molestia${sel.checkin.dolores > 1 ? 's' : ''}` : ''}</span>}
          {sel?.habits && <span className="fx-chip">💧 {sel.habits.vasos} vasos{sel.habits.sueno != null ? ` · 😴 ${sel.habits.sueno} h` : ''}{sel.habits.pasos != null ? ` · 👣 ${sel.habits.pasos.toLocaleString('es-AR')}` : ''}</span>}
          {sel?.kcal != null && <span className="fx-chip">🍽️ {sel.kcal} kcal registradas</span>}
        </div>
        {sel?.sessions?.map((s: any) => <div key={s.id} className="cal-entreno"><strong>{s.titulo}</strong><p>{s.hora?.slice(0,5)} · {s.estado === 'hecha' ? 'Completado' : 'Programado'}</p>{esAlumno && s.estado !== 'hecha' && onEntrenar && <button className="btn-primary" onClick={() => onEntrenar(s.id)}>Abrir entrenamiento</button>}</div>)}
        {sel?.workouts?.length ? sel.workouts.map((w: any) => (
          <div key={w.id} className="cal-entreno">
            <div className="cal-entreno-head"><Dumbbell size={16} /><strong>{w.day_name}</strong><small>{w.routine_title}</small></div>
            <WorkoutDetail log={{ ...w, performed_on: seleccion }} />
          </div>
        )) : (
          <p className="fx-nota">{seleccion > hoy ? 'Día futuro.' : 'No hay entrenamiento guardado este día.'}</p>
        )}
        {esAlumno && seleccion >= hoy && !sel?.workouts?.length && (
          <button type="button" className={sel?.planned ? 'btn-ghost' : 'btn-primary'} disabled={guardando} onClick={() => togglePlan(seleccion)}>
            {sel?.planned ? 'Quitar de mi plan' : 'Planificar que voy a entrenar'}
          </button>
        )}
      </section>
    </div>
  );
}
