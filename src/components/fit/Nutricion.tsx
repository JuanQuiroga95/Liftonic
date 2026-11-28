"use client";

import dynamic from 'next/dynamic';
import { FeatureSurface } from './TrainingFeatures';
import { listaCompras } from '@/lib/fitness/compras';
import { lunesDe } from '@/lib/fitness/sesiones';
const BarcodeScanner = dynamic(() => import('@/components/fitness/EscanerBarras'), {ssr:false});
import { useCallback, useEffect, useState } from 'react';
import { Camera, Image as ImageIcon, PenLine, Search, Star, Plus, Trash2, X, Sparkles, Calculator } from 'lucide-react';
import {
  MOMENTOS, ETIQUETA_MOMENTO, ICONO_MOMENTO, macrosDe, totales, momentosDelDia, conRegistrados,
  OBJETIVOS_NUTRI, ETIQUETA_OBJETIVO, TRABAJOS, ETIQUETA_TRABAJO, INTENSIDADES, RITMOS, FACTORES_ACTIVIDAD, gastoEnergetico,
  type Momento, type ItemNutri, type Alimento, type ComidaPlan,
} from '@/lib/fit/nutrition';
import { fitApi, mensajeError, todayLocal, addDays, fechaLarga, achicarImagen, vibrar } from './api';
import { Habitos } from './Seguimiento';

// Nutrición (adaptado del Fitness de Wellness). Lo que registra el alumno es una ESTIMACIÓN.

const MACROS = [
  { k: 'prot', obj: 'prot_g', label: 'Proteínas', color: '#a855f7' },
  { k: 'carb', obj: 'carb_g', label: 'Carbohidratos', color: '#38bdf8' },
  { k: 'grasa', obj: 'grasa_g', label: 'Grasas', color: '#f59e0b' },
] as const;

const r1 = (n: number) => Math.round(n * 10) / 10;

// ─── Piezas compartidas ───────────────────────────────────────────────────────
function ResumenDia({ d }: { d: any }) {
  const t = d.totales, o = d.objetivo;
  const pct = o?.kcal_obj ? Math.min(100, Math.round(t.kcal / o.kcal_obj * 100)) : 0;
  const pasado = o?.kcal_obj && t.kcal > o.kcal_obj * 1.1;
  return (
    <section className="fx-card nu-resumen">
      <div className="nu-kcal">
        <div className="nu-anillo" style={{ ['--p' as any]: pct, ['--c' as any]: pasado ? '#ef4444' : '#a855f7' }}>
          <strong>{t.kcal}</strong><small>{o?.kcal_obj ? `de ${Math.round(o.kcal_obj)}` : 'kcal'}</small>
        </div>
        <div className="nu-kcal-texto">
          <p className="fx-eyebrow">Calorías del día · estimadas</p>
          {o?.kcal_obj ? (
            <p>{pasado ? `Pasado por ${Math.round(t.kcal - o.kcal_obj)} kcal` : `Faltan ${Math.max(0, Math.round(o.kcal_obj - t.kcal))} kcal`}</p>
          ) : <p className="fx-nota">Sin objetivo de calorías: no hay plan con números ni test hecho.</p>}
          {o && <small className="fx-nota">{o.tipo === 'entreno' ? '🏋️ Objetivo de día de entrenamiento' : o.tipo === 'descanso' ? '🛋️ Objetivo de día de descanso' : o.tipo === 'test' ? `Objetivo del test${d.extraPasos ? ` (+${d.extraPasos} kcal por los pasos)` : ''}` : 'Objetivo del plan'}</small>}
        </div>
        {d.score && <div className="nu-score"><strong>{d.score.score}</strong><small>{d.score.nivel}</small></div>}
      </div>
      <div className="nu-macros">
        {MACROS.map(m => {
          const obj = o?.[m.obj];
          const v = t[m.k];
          return (
            <div key={m.k} className="nu-macro">
              <div className="nu-macro-top"><span>{m.label}</span><strong>{r1(v)}{obj ? ` / ${Math.round(obj)}` : ''} g</strong></div>
              <div className="nu-barra"><span style={{ width: obj ? `${Math.min(100, v / obj * 100)}%` : v ? '100%' : '0%', background: m.color }} /></div>
            </div>
          );
        })}
      </div>
      {d.score?.tips?.length > 0 && (
        <ul className="nu-tips">{d.score.tips.map((tip: any, i: number) => <li key={i}>{tip.tipo === 'ok' ? '✅' : tip.tipo === 'alerta' ? '⚠️' : 'ℹ️'} {tip.texto}</li>)}</ul>
      )}
    </section>
  );
}

function PlanVista({ plan, titulo = 'Plan de tu profe' }: { plan: any; titulo?: string }) {
  if (!plan) return null;
  const comidas: ComidaPlan[] = plan.comidas || [];
  return (
    <section className="fx-card nu-plan">
      <p className="fx-eyebrow">{titulo} · desde {fechaLarga(plan.desde)}</p>
      {plan.kcal_obj && (
        <p className="nu-objetivos">🎯 {Math.round(plan.kcal_obj)} kcal{plan.prot_g ? ` · P ${Math.round(plan.prot_g)} g` : ''}{plan.carb_g ? ` · C ${Math.round(plan.carb_g)} g` : ''}{plan.grasa_g ? ` · G ${Math.round(plan.grasa_g)} g` : ''}
          {plan.obj_entreno?.kcal_obj ? <><br />🏋️ Días de entreno: {Math.round(plan.obj_entreno.kcal_obj)} kcal</> : null}</p>
      )}
      {plan.guia && <p className="nu-guia">{plan.guia}</p>}
      {comidas.length > 0 && (
        <div className="nu-comidas-plan">
          {comidas.map((c, i) => (
            <details key={i} className="nu-comida-plan">
              <summary><span>{ICONO_MOMENTO[c.momento]}</span><span><small>{ETIQUETA_MOMENTO[c.momento]}</small><strong>{c.titulo}</strong></span></summary>
              {c.descripcion && <p>{c.descripcion}</p>}
              {c.porciones && <p className="fx-nota">📏 {c.porciones}</p>}
              {c.alternativas?.length > 0 && <div className="nu-alternativas"><small>Alternativas:</small><ul>{c.alternativas.map((a, j) => <li key={j}>{a}</li>)}</ul></div>}
            </details>
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Alumno ───────────────────────────────────────────────────────────────────
export function NutricionAlumno() {
  const hoy = todayLocal();
  const [fecha, setFecha] = useState(hoy);
  const [d, setD] = useState<any>(null);
  const [info, setInfo] = useState<any>(null);
  const [scan, setScan] = useState<any>(null);
  const [agregando, setAgregando] = useState<Momento | null>(null);
  const [test, setTest] = useState(false);
  const [error, setError] = useState('');
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    fitApi('nutrition').then(setInfo).catch(e => setError(mensajeError(e)));
    fitApi('nutrition/scan').then(setScan).catch(() => {});
  }, [recarga]);
  useEffect(() => {
    fitApi(`nutrition/logs?fecha=${fecha}`).then(setD).catch(e => setError(mensajeError(e)));
  }, [fecha, recarga]);

  const recargar = () => setRecarga(n => n + 1);

  if (error) return <p role="alert" className="fx-error">{error}</p>;
  if (!d || !info) return <p className="fx-nota">Cargando nutrición…</p>;
  if (test || (!info.plan && !info.perfil)) {
    return <TestNutricion inicial={info.perfil?.respuestas} onListo={() => { setTest(false); recargar(); }} onCancelar={info.perfil ? () => setTest(false) : undefined} />;
  }

  const base = d.comidasTest ? momentosDelDia(d.comidasTest.comidas, d.comidasTest.snacks) : (['desayuno', 'almuerzo', 'merienda', 'cena'] as Momento[]);
  const planMomentos = (info.plan?.comidas || []).map((c: ComidaPlan) => c.momento);
  const momentos = conRegistrados(Array.from(new Set([...base, ...planMomentos])) as Momento[], d.logs.map((l: any) => l.momento));

  async function borrar(id: number) {
    if (!confirm('¿Borrar este registro?')) return;
    await fitApi(`nutrition/logs?id=${id}`, 'DELETE').catch(() => {});
    recargar();
  }

  return (
    <div className="fx-stack nu">
      <div className="nu-dia">
        <button type="button" className="cal-nav" onClick={() => setFecha(addDays(fecha, -1))} aria-label="Día anterior">‹</button>
        <div><strong>{fecha === hoy ? 'Hoy' : fechaLarga(fecha)}</strong>{d.entrena && <small>🏋️ Día de entreno</small>}</div>
        <button type="button" className="cal-nav" onClick={() => setFecha(addDays(fecha, 1))} disabled={fecha >= hoy} aria-label="Día siguiente">›</button>
      </div>

      <ResumenDia d={d} />
      <ShoppingList plans={[info.plan, ...(info.historial || [])].filter(Boolean)} date={fecha}/>

      <section className="fx-card">
        <div className="fx-fila-titulo">
          <h3>Diario de comidas</h3>
          {scan && !scan.habilitada && <small className="fx-nota">📷 {scan.motivo}</small>}
          {scan?.habilitada && <small className="fx-nota">📷 {scan.fotos.restantes}/{scan.fotos.tope} fotos hoy</small>}
        </div>
        <div className="nu-momentos">
          {momentos.map(m => {
            const regs = d.logs.filter((l: any) => l.momento === m);
            const t = totales(regs.flatMap((r: any) => r.items));
            return (
              <div key={m} className="nu-momento">
                <div className="nu-momento-head">
                  <span className="nu-momento-icono">{ICONO_MOMENTO[m]}</span>
                  <div><strong>{ETIQUETA_MOMENTO[m]}</strong>{regs.length > 0 && <small>{t.kcal} kcal · P {t.prot} · C {t.carb} · G {t.grasa}</small>}</div>
                  <button type="button" className="nu-agregar" onClick={() => setAgregando(m)} aria-label={`Agregar a ${ETIQUETA_MOMENTO[m]}`}><Plus size={18} /></button>
                </div>
                {regs.map((r: any) => (
                  <ul key={r.id} className="nu-items">
                    {r.items.map((i: ItemNutri, j: number) => <li key={j}><span>{i.nombre} <small>{i.gramos} g</small></span><span>{i.kcal} kcal</span></li>)}
                    <li className="nu-items-borrar"><button type="button" onClick={() => borrar(r.id)}><Trash2 size={14} /> Borrar</button></li>
                  </ul>
                ))}
              </div>
            );
          })}
        </div>
      </section>

      <PlanVista plan={info.plan} />

      {info.perfil?.meta && !info.plan?.kcal_obj && (
        <section className="fx-card nu-meta-mini">
          <p className="fx-eyebrow">Tu franja según el test</p>
          <p><strong>{info.perfil.meta.kcal_min}–{info.perfil.meta.kcal_max} kcal</strong> · P {info.perfil.meta.prot_g} g · C {info.perfil.meta.carb_g} g · G {info.perfil.meta.grasa_g} g</p>
          <button type="button" className="btn-ghost" onClick={() => setTest(true)}>Rehacer el test</button>
        </section>
      )}

      <Habitos />

      {agregando && (
        <AgregarComida momento={agregando} fecha={fecha} scan={scan} sugerencias={d.sugerencias?.[agregando] || []}
          onCerrar={() => setAgregando(null)} onGuardado={() => { setAgregando(null); recargar(); }} />
      )}
    </div>
  );
}

// Un ítem en preparación: alimento elegido + gramos (los macros se recalculan siempre)
type Borrador = { key: string; alimento: Alimento | null; nombre: string; gramos: number; fuente?: string };
const itemDe = (b: Borrador): ItemNutri | null => b.alimento
  ? { alimento_id: b.alimento.id || null, nombre: b.nombre, gramos: b.gramos, ...macrosDe(b.alimento, b.gramos) }
  : null;

const PROPIO_VACIO = { nombre: '', kcal: '', prot: '', carb: '', grasa: '', porcion_nombre: '', porcion_gramos: '' };

function AgregarComida({ momento, fecha, scan, sugerencias, onCerrar, onGuardado }: {
  momento: Momento; fecha: string; scan: any; sugerencias: (ItemNutri & { veces: number })[]; onCerrar: () => void; onGuardado: () => void;
}) {
  const [modo, setModo] = useState<'buscar' | 'foto' | 'texto' | 'frecuentes' | 'propio' | 'barras'>(sugerencias.length ? 'frecuentes' : 'buscar');
  const [items, setItems] = useState<Borrador[]>([]);
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<Alimento[]>([]);
  const [texto, setTexto] = useState('');
  const [foto, setFoto] = useState<string | null>(null);
  const [analizando, setAnalizando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [propio, setPropio] = useState(PROPIO_VACIO);

  useEffect(() => {
    if (q.trim().length < 2) { setResultados([]); return; }
    const t = setTimeout(() => fitApi(`nutrition/foods?q=${encodeURIComponent(q)}`).then(d => setResultados(d.foods)).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q]);

  const agregar = (a: Alimento, gramos?: number) => {
    vibrar(8);
    setItems(xs => [...xs, { key: `${a.id}-${Date.now()}-${xs.length}`, alimento: a, nombre: a.nombre, gramos: gramos || a.porciones?.[0]?.gramos || 100 }]);
  };
  const leerCodigo = useCallback(async (codigo: string) => {
    setError(''); setAnalizando(true);
    try {
      const response = await fetch('/api/fitness/alimentos?barras=' + encodeURIComponent(codigo));
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo consultar el producto');
      if (!data.alimento) throw new Error('Producto no encontrado. Podés cargarlo manualmente.');
      const a = {...data.alimento, id: 'barcode-' + codigo};
      setItems(xs => [...xs, {key: 'barcode-' + Date.now(), alimento:a, nombre:a.nombre, gramos:a.porciones?.[0]?.gramos || 100}]);
      setModo('buscar');
    } catch(e) {setError(mensajeError(e));} finally {setAnalizando(false);}
  }, []);
  const cambiar = (key: string, c: Partial<Borrador>) => setItems(xs => xs.map(x => x.key === key ? { ...x, ...c } : x));

  async function analizar(tipo: 'foto' | 'texto', imagen?: string) {
    setAnalizando(true); setError('');
    try {
      const d = await fitApi('nutrition/scan', 'POST', tipo === 'foto' ? { tipo, imagen } : { tipo, texto });
      if (d.vacia) setError(tipo === 'foto' ? 'No reconocimos comida en la foto. Probá con otra o cargala a mano.' : 'No encontramos alimentos en el texto.');
      setItems(xs => [...xs, ...d.items.map((it: any, i: number) => ({
        key: `ia-${Date.now()}-${i}`, alimento: it.alimento, nombre: it.alimento?.nombre || it.detectado, gramos: it.gramos, fuente: it.fuente,
      }))]);
    } catch (e) { setError(mensajeError(e)); } finally { setAnalizando(false); }
  }

  async function crearPropio() {
    setError('');
    try {
      const body = Object.fromEntries(Object.entries(propio).map(([k, v]) => [k, ['nombre', 'porcion_nombre'].includes(k) ? v : v === '' ? null : Number(v)]));
      const d = await fitApi('nutrition/foods', 'POST', body);
      agregar(d.food);
      setPropio(PROPIO_VACIO);
      setModo('buscar');
    } catch (e) { setError(mensajeError(e)); }
  }

  const listos = items.map(itemDe);
  const pendientes = items.filter(i => !i.alimento).length;
  const t = totales(listos.filter((x): x is ItemNutri => !!x));

  async function guardar() {
    if (!items.length || pendientes || guardando) return;
    setGuardando(true); setError('');
    try {
      await fitApi('nutrition/logs', 'POST', { fecha, momento, items: listos });
      vibrar([10, 40, 10]);
      onGuardado();
    } catch (e) { setError(mensajeError(e)); setGuardando(false); }
  }

  const MODOS = [
    ['frecuentes', 'Frecuentes', Star, sugerencias.length > 0],
    ['buscar', 'Buscar', Search, true],
    ['barras', 'Código de barras', Camera, true],
    ['foto', 'Foto IA', Camera, !!scan?.habilitada],
    ['texto', 'Escribir IA', PenLine, !!scan?.habilitada],
    ['propio', 'Nuevo alimento', Plus, true],
  ] as const;

  return (
    <div className="fx-modal" role="dialog" aria-modal="true" aria-label={`Agregar a ${ETIQUETA_MOMENTO[momento]}`}>
      <div className="fx-modal-caja">
        <div className="fx-modal-head">
          <h3>{ICONO_MOMENTO[momento]} {ETIQUETA_MOMENTO[momento]}</h3>
          <button type="button" className="fx-cerrar" onClick={onCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="fx-segmento nu-modos">
          {MODOS.filter(m => m[3]).map(([k, label, Icon]) => (
            <button key={k} type="button" aria-pressed={modo === k} onClick={() => setModo(k)}><Icon size={15} /> {label}</button>
          ))}
        </div>

        <div className="fx-modal-cuerpo">
          {modo === 'barras' && <FeatureSurface>{analizando ? <p>Buscando producto…</p> : <BarcodeScanner onCodigo={leerCodigo} onCerrar={() => setModo('buscar')}/>}</FeatureSurface>}
          {modo === 'frecuentes' && (
            <ul className="nu-resultados">{sugerencias.map((s, i) => (
              <li key={i}><button type="button" onClick={() => {
                const a: Alimento = { id: s.alimento_id || '', nombre: s.nombre, kcal: s.kcal / s.gramos * 100, prot: s.prot / s.gramos * 100, carb: s.carb / s.gramos * 100, grasa: s.grasa / s.gramos * 100, porciones: [] };
                agregar(a, s.gramos);
              }}><span>{s.nombre}</span><small>{s.gramos} g · {s.kcal} kcal · {s.veces}×</small></button></li>
            ))}</ul>
          )}

          {modo === 'buscar' && (
            <>
              <div className="fx-buscador"><Search size={16} /><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Ej.: arroz, pollo, banana…" aria-label="Buscar alimento" /></div>
              <ul className="nu-resultados">{resultados.map(a => (
                <li key={a.id}><button type="button" onClick={() => agregar(a)}>
                  <span>{a.nombre}{a.propio && <em className="nu-propio">propio</em>}</span>
                  <small>{Math.round(a.kcal)} kcal · P {a.prot} · C {a.carb} · G {a.grasa} <i>/100 g</i></small>
                </button></li>
              ))}</ul>
              {q.trim().length >= 2 && !resultados.length && <p className="fx-nota">Sin resultados. Podés crearlo en «Nuevo alimento».</p>}
            </>
          )}

          {modo === 'foto' && (
            <div className="nu-scan">
              <p className="fx-nota"><Sparkles size={14} /> Sacale una foto al plato y la IA propone los alimentos y cantidades. Revisá y corregí antes de guardar. Te quedan {scan?.fotos?.restantes} fotos hoy.</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {foto && <img src={foto} alt="Foto del plato" className="nu-scan-foto" />}
              <div className="fx-grid-2">
                <label className={`btn-outline-blue nu-scan-btn${analizando ? ' is-disabled' : ''}`}>
                  <Camera size={16} /> Sacar foto
                  <input type="file" accept="image/*" capture="environment" hidden disabled={analizando} onChange={e => elegirFoto(e)} />
                </label>
                <label className={`btn-outline-blue nu-scan-btn${analizando ? ' is-disabled' : ''}`}>
                  <ImageIcon size={16} /> Elegir de la galería
                  <input type="file" accept="image/*" hidden disabled={analizando} onChange={e => elegirFoto(e)} />
                </label>
              </div>
              {analizando && <p className="nu-analizando">✨ Analizando tu plato…</p>}
            </div>
          )}

          {modo === 'texto' && (
            <div className="nu-scan">
              <p className="fx-nota"><Sparkles size={14} /> Contá qué comiste y la IA lo convierte en alimentos con cantidades. Ej.: «2 huevos revueltos, 1 tostada con queso y un café con leche». Te quedan {scan?.textos?.restantes} hoy.</p>
              <textarea className="fx-textarea" value={texto} maxLength={600} onChange={e => setTexto(e.target.value)} rows={3} placeholder="¿Qué comiste?" />
              <button type="button" className="btn-primary" disabled={analizando || texto.trim().length < 3} onClick={() => analizar('texto')}>{analizando ? 'Analizando…' : 'Analizar'}</button>
            </div>
          )}

          {modo === 'propio' && (
            <div className="nu-propio-form">
              <p className="fx-nota">Para productos de marca o recetas que no están. Copiá los valores por 100 g de la etiqueta. Queda disponible para vos y tu profe.</p>
              <label className="fx-campo">Nombre<input value={propio.nombre} onChange={e => setPropio({ ...propio, nombre: e.target.value })} placeholder="Ej.: Yogur proteico frutilla" /></label>
              <div className="fx-grid-4">
                {([['kcal', 'Kcal'], ['prot', 'Prot. (g)'], ['carb', 'Carb. (g)'], ['grasa', 'Grasa (g)']] as const).map(([k, l]) => (
                  <label key={k} className="fx-campo">{l}<input type="number" inputMode="decimal" min={0} value={propio[k]} onChange={e => setPropio({ ...propio, [k]: e.target.value })} /></label>
                ))}
              </div>
              <div className="fx-grid-2">
                <label className="fx-campo">Porción (opcional)<input value={propio.porcion_nombre} onChange={e => setPropio({ ...propio, porcion_nombre: e.target.value })} placeholder="1 pote" /></label>
                <label className="fx-campo">Gramos de la porción<input type="number" inputMode="numeric" value={propio.porcion_gramos} onChange={e => setPropio({ ...propio, porcion_gramos: e.target.value })} placeholder="190" /></label>
              </div>
              <button type="button" className="btn-primary" onClick={crearPropio}>Crear y agregar</button>
            </div>
          )}

          {items.length > 0 && (
            <div className="nu-borrador">
              <p className="fx-eyebrow">A guardar · {t.kcal} kcal · P {t.prot} · C {t.carb} · G {t.grasa}</p>
              {items.map(i => {
                const it = itemDe(i);
                return (
                  <div key={i.key} className={`nu-borrador-item${!i.alimento ? ' is-pend' : ''}`}>
                    <div className="nu-borrador-nombre">
                      <strong>{i.nombre}</strong>
                      <small>{!i.alimento ? 'Sin datos nutricionales: quitalo y buscalo a mano' : `${it?.kcal} kcal${i.fuente === 'ia' ? ' · estimado por IA' : i.fuente === 'base' ? ' · de la base' : ''}`}</small>
                    </div>
                    {i.alimento?.porciones?.length ? (
                      <select value="" onChange={e => e.target.value && cambiar(i.key, { gramos: Number(e.target.value) })} aria-label="Porción">
                        <option value="">Porción…</option>
                        {i.alimento.porciones.map(p => <option key={p.descripcion} value={p.gramos}>{p.descripcion} ({p.gramos} g)</option>)}
                      </select>
                    ) : null}
                    <label className="nu-gramos"><input type="number" inputMode="numeric" min={1} max={5000} value={i.gramos} onChange={e => cambiar(i.key, { gramos: Math.max(1, Number(e.target.value) || 1) })} aria-label="Gramos" /> g</label>
                    <button type="button" className="nu-quitar" onClick={() => setItems(xs => xs.filter(x => x.key !== i.key))} aria-label={`Quitar ${i.nombre}`}><Trash2 size={16} /></button>
                  </div>
                );
              })}
            </div>
          )}
          {error && <p role="alert" className="fx-error">{error}</p>}
        </div>

        <div className="fx-modal-pie">
          <button type="button" className="btn-ghost" onClick={onCerrar}>Cancelar</button>
          <button type="button" className="fx-cta" disabled={!items.length || pendientes > 0 || guardando || analizando} onClick={guardar}>
            {guardando ? 'Guardando…' : `Guardar${items.length ? ` (${items.length})` : ''}`}
          </button>
        </div>
      </div>
    </div>
  );

  async function elegirFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const img = await achicarImagen(f);
      setFoto(img);
      await analizar('foto', img);
    } catch (err) { setError(mensajeError(err)); }
  }
}

// ─── Test de nutrición (alumno) ───────────────────────────────────────────────
function opciones(r: any, set: (k: string, v: any) => void, k: string, lista: readonly (readonly [string, string, string?])[]) {
  return (
    <div className="nu-opciones">{lista.map(([v, label, sub]) => (
      <button key={v} type="button" aria-pressed={r[k] === v} onClick={() => set(k, v)}><strong>{label}</strong>{sub && <small>{sub}</small>}</button>
    ))}</div>
  );
}

function TestNutricion({ inicial, onListo, onCancelar }: { inicial?: any; onListo: () => void; onCancelar?: () => void }) {
  const [r, setR] = useState<any>(inicial || { objetivo: 'mantener', sexo: 'masculino', trabajo: 'sentado', entrenos_semana: 3, minutos_entreno: 60, intensidad: 'moderada', ritmo: 'moderado', comidas: 3, snacks: 1 });
  const [meta, setMeta] = useState<any>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const set = (k: string, v: any) => setR((x: any) => ({ ...x, [k]: v }));
  const num = (v: string) => (v === '' ? null : Number(v));

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true); setError('');
    try {
      const d = await fitApi('nutrition', 'POST', { type: 'test', hoy: todayLocal(), respuestas: r });
      setMeta(d.perfil.meta);
    } catch (err) { setError(mensajeError(err)); } finally { setGuardando(false); }
  }

  if (meta) {
    return (
      <section className="fx-card fx-hero nu-meta">
        <p className="fx-eyebrow">Tu punto de partida</p>
        <h3 className="fx-hero-titulo">{meta.kcal_min}–{meta.kcal_max} kcal por día</h3>
        <ul className="fx-hero-datos">
          <li style={{ ['--i' as any]: 0 }}><strong>{meta.prot_g} g</strong><span>Proteínas</span></li>
          <li style={{ ['--i' as any]: 1 }}><strong>{meta.carb_g} g</strong><span>Carbohidratos</span></li>
          <li style={{ ['--i' as any]: 2 }}><strong>{meta.grasa_g} g</strong><span>Grasas</span></li>
          <li style={{ ['--i' as any]: 3 }}><strong>{meta.mantenimiento}</strong><span>Mantenimiento</span></li>
        </ul>
        {meta.fecha_meta && <p>Llegarías a tu peso objetivo cerca del {fechaLarga(meta.fecha_meta)} (≈ {meta.kg_semana} kg por semana).</p>}
        {meta.avisos.map((a: string, i: number) => <p key={i} className="fx-aviso">{a}</p>)}
        <p className="fx-nota">Es una referencia calculada con fórmulas estándar. Si tu profe te arma un plan, vale el de tu profe.</p>
        <button type="button" className="fx-cta" onClick={onListo}>Empezar a registrar</button>
      </section>
    );
  }

  return (
    <form className="fx-card nu-test" onSubmit={enviar}>
      <p className="fx-eyebrow">Test de nutrición · 1 minuto</p>
      <h3>Armemos tu punto de partida</h3>
      <p className="fx-nota">Con tus respuestas calculamos una franja de calorías y macros. Tu profe lo ve y puede ajustarlo con un plan.</p>

      <fieldset><legend>¿Cuál es tu objetivo?</legend>{opciones(r, set, 'objetivo', OBJETIVOS_NUTRI.map(o => [o, ETIQUETA_OBJETIVO[o]] as const))}</fieldset>
      <fieldset><legend>Sexo biológico</legend>{opciones(r, set, 'sexo', [['masculino', 'Masculino'], ['femenino', 'Femenino']])}</fieldset>
      <div className="fx-grid-3">
        <label className="fx-campo">Edad<input type="number" required min={14} max={100} value={r.edad ?? ''} onChange={e => set('edad', num(e.target.value))} /></label>
        <label className="fx-campo">Altura (cm)<input type="number" required min={120} max={230} value={r.altura ?? ''} onChange={e => set('altura', num(e.target.value))} /></label>
        <label className="fx-campo">Peso (kg)<input type="number" required min={30} max={300} step={0.1} value={r.peso ?? ''} onChange={e => set('peso', num(e.target.value))} /></label>
      </div>
      {(r.objetivo === 'perder' || r.objetivo === 'ganar') && (
        <div className="fx-grid-2">
          <label className="fx-campo">Peso objetivo (opcional)<input type="number" min={30} max={300} step={0.1} value={r.peso_objetivo ?? ''} onChange={e => set('peso_objetivo', num(e.target.value))} /></label>
          <label className="fx-campo">Ritmo<select value={r.ritmo} onChange={e => set('ritmo', e.target.value)}>{RITMOS.map(x => <option key={x} value={x}>{x === 'suave' ? 'Suave' : x === 'moderado' ? 'Moderado' : 'Rápido'}</option>)}</select></label>
        </div>
      )}
      <fieldset><legend>¿Cómo es tu día (sin contar el entrenamiento)?</legend>{opciones(r, set, 'trabajo', TRABAJOS.map(t => [t, ...ETIQUETA_TRABAJO[t]] as const))}</fieldset>
      <div className="fx-grid-3">
        <label className="fx-campo">Entrenos por semana<input type="number" required min={0} max={14} value={r.entrenos_semana ?? ''} onChange={e => set('entrenos_semana', num(e.target.value))} /></label>
        <label className="fx-campo">Minutos por entreno<input type="number" min={15} max={240} value={r.minutos_entreno ?? ''} onChange={e => set('minutos_entreno', num(e.target.value))} /></label>
        <label className="fx-campo">Intensidad<select value={r.intensidad} onChange={e => set('intensidad', e.target.value)}>{INTENSIDADES.map(x => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}</select></label>
      </div>
      <div className="fx-grid-3">
        <label className="fx-campo">% de grasa (si lo sabés)<input type="number" min={3} max={60} step={0.1} value={r.grasa_pct ?? ''} onChange={e => set('grasa_pct', num(e.target.value))} /></label>
        <label className="fx-campo">Comidas principales<select value={r.comidas} onChange={e => set('comidas', Number(e.target.value))}>{[2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="fx-campo">Colaciones<select value={r.snacks} onChange={e => set('snacks', Number(e.target.value))}>{[0, 1, 2].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      </div>
      {error && <p role="alert" className="fx-error">{error}</p>}
      <div className="fx-acciones">
        {onCancelar && <button type="button" className="btn-ghost" onClick={onCancelar}>Cancelar</button>}
        <button className="fx-cta" disabled={guardando}>{guardando ? 'Calculando…' : 'Calcular'}</button>
      </div>
    </form>
  );
}

// ─── Profe ────────────────────────────────────────────────────────────────────
const comidaVacia = (): ComidaPlan => ({ momento: 'almuerzo', titulo: '', descripcion: '', porciones: '', alternativas: [] });

/** Interruptor del escaneo con IA para un alumno. Lo usan la pestaña Nutrición y la lista de alumnos. */
export function ScanSwitch({ studentId, compacto = false, inicial }: { studentId: string; compacto?: boolean; inicial?: boolean }) {
  const [scan, setScan] = useState<any>(inicial === undefined ? null : { enabled: inicial });
  useEffect(() => {
    // En la lista de alumnos ya viene el estado; solo la ficha completa pide el uso
    if (inicial !== undefined) return;
    fitApi(`nutrition/scan?student_id=${studentId}`).then(setScan).catch(() => {});
  }, [studentId, inicial]);

  async function toggle() {
    const enabled = !scan?.enabled;
    setScan((s: any) => ({ ...s, enabled }));
    try { await fitApi('nutrition/scan', 'PATCH', { student_id: studentId, enabled }); }
    catch (e) { setScan((s: any) => ({ ...s, enabled: !enabled })); alert(mensajeError(e)); }
  }

  const sw = <button type="button" role="switch" aria-checked={!!scan?.enabled} disabled={!scan} className={`fx-switch${scan?.enabled ? ' is-on' : ''}`} onClick={toggle} aria-label="Escaneo de comidas con IA"><span /></button>;
  if (compacto) return <label className="fx-switch-fila">{sw}<span>📷 Escaneo IA</span></label>;

  return (
    <section className="fx-card nu-ia">
      <div className="nu-ia-texto">
        <p className="fx-eyebrow"><Sparkles size={13} /> Escaneo de comidas con IA</p>
        <h3>{scan?.enabled ? 'Habilitado para este alumno' : 'Deshabilitado para este alumno'}</h3>
        <p className="fx-nota">
          Con el escaneo el alumno saca una foto del plato o escribe lo que comió y la IA lo carga. Habilitalo solo a quien lo necesite para controlar el costo.
          {scan && ` Tope diario: ${scan.topes.fotos} fotos y ${scan.topes.textos} textos. Últimos 30 días: ${scan.uso30.fotos} fotos y ${scan.uso30.textos} textos.`}
        </p>
        {scan && !scan.configurada && <p className="fx-aviso">Falta configurar la clave de la IA (GOOGLE_GENERATIVE_AI_API_KEY) en el servidor.</p>}
      </div>
      {sw}
    </section>
  );
}

export function NutricionProfe({ studentId }: { studentId: string }) {
  const hoy = todayLocal();
  const [info, setInfo] = useState<any>(null);
  const [editando, setEditando] = useState(false);
  const [fecha, setFecha] = useState(hoy);
  const [diario, setDiario] = useState<any>(null);
  const [error, setError] = useState('');
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    fitApi(`nutrition?student_id=${studentId}`).then(setInfo).catch(e => setError(mensajeError(e)));
  }, [studentId, recarga]);
  useEffect(() => {
    fitApi(`nutrition/logs?fecha=${fecha}&student_id=${studentId}`).then(setDiario).catch(() => {});
  }, [studentId, fecha, recarga]);

  if (error) return <p role="alert" className="fx-error">{error}</p>;
  if (!info) return <p className="fx-nota">Cargando nutrición…</p>;

  return (
    <div className="fx-stack">
      <ScanSwitch studentId={studentId} />

      {info.perfil?.meta && (
        <section className="fx-card">
          <p className="fx-eyebrow">Test de nutrición del alumno</p>
          <p><strong>{info.perfil.meta.kcal_min}–{info.perfil.meta.kcal_max} kcal</strong> · P {info.perfil.meta.prot_g} g · C {info.perfil.meta.carb_g} g · G {info.perfil.meta.grasa_g} g · mantenimiento {info.perfil.meta.mantenimiento} kcal</p>
          <p className="fx-nota">Objetivo: {ETIQUETA_OBJETIVO[info.perfil.respuestas.objetivo as keyof typeof ETIQUETA_OBJETIVO]} · {info.perfil.respuestas.peso} kg · {info.perfil.respuestas.altura} cm · {info.perfil.respuestas.edad} años · {info.perfil.respuestas.entrenos_semana} entrenos/semana</p>
        </section>
      )}

      {editando ? (
        <PlanEditor studentId={studentId} plan={info.plan} perfil={info.perfil} onCancelar={() => setEditando(false)} onGuardado={() => { setEditando(false); setRecarga(n => n + 1); }} />
      ) : (
        <>
          {info.plan ? <PlanVista plan={info.plan} titulo="Plan vigente" /> : <section className="fx-card"><p className="fx-nota">Este alumno todavía no tiene plan de alimentación.</p></section>}
          <div className="fx-acciones">
            <button type="button" className="btn-primary" onClick={() => setEditando(true)}>{info.plan ? 'Nueva versión del plan' : 'Armar plan de alimentación'}</button>
          </div>
          {info.historial?.length > 0 && (
            <details className="fx-card">
              <summary>Versiones anteriores ({info.historial.length})</summary>
              {info.historial.map((p: any) => <div key={p.id} className="nu-historial"><span>Desde {fechaLarga(p.desde)}{p.kcal_obj ? ` · ${Math.round(p.kcal_obj)} kcal` : ''}</span>
                <button type="button" className="btn-danger" onClick={async () => { if (confirm('¿Borrar esta versión?')) { await fitApi(`nutrition?student_id=${studentId}&id=${p.id}`, 'DELETE'); setRecarga(n => n + 1); } }}>Borrar</button></div>)}
            </details>
          )}
        </>
      )}

      <section className="fx-card">
        <div className="fx-fila-titulo">
          <h3>Lo que comió</h3>
          <input type="date" className="fx-input-fecha" max={hoy} value={fecha} onChange={e => e.target.value && setFecha(e.target.value)} aria-label="Día" />
        </div>
        {!diario ? <p className="fx-nota">Cargando…</p> : !diario.logs.length ? <p className="fx-nota">Sin comidas registradas este día.</p> : (
          <>
            <ResumenDia d={diario} />
            {MOMENTOS.filter(m => diario.logs.some((l: any) => l.momento === m)).map(m => (
              <div key={m} className="nu-momento">
                <div className="nu-momento-head"><span className="nu-momento-icono">{ICONO_MOMENTO[m]}</span><div><strong>{ETIQUETA_MOMENTO[m]}</strong></div></div>
                <ul className="nu-items">{diario.logs.filter((l: any) => l.momento === m).flatMap((l: any) => l.items).map((i: ItemNutri, j: number) => (
                  <li key={j}><span>{i.nombre} <small>{i.gramos} g</small></span><span>{i.kcal} kcal</span></li>
                ))}</ul>
              </div>
            ))}
          </>
        )}
      </section>

      <Habitos studentId={studentId} />
    </div>
  );
}

type Objs = { kcal_obj: string; prot_g: string; carb_g: string; grasa_g: string };
const CAMPOS_OBJ = [['kcal_obj', 'Kcal'], ['prot_g', 'Proteínas (g)'], ['carb_g', 'Carbohidratos (g)'], ['grasa_g', 'Grasas (g)']] as const;

function camposObjetivos(v: Objs, set: (x: Objs) => void) {
  return (
    <div className="fx-grid-4">
      {CAMPOS_OBJ.map(([k, l]) => (
        <label key={k} className="fx-campo">{l}<input type="number" inputMode="numeric" min={0} value={v[k]} onChange={e => set({ ...v, [k]: e.target.value })} /></label>
      ))}
    </div>
  );
}

function PlanEditor({ studentId, plan, perfil, onCancelar, onGuardado }: { studentId: string; plan: any; perfil: any; onCancelar: () => void; onGuardado: () => void }) {
  const n = (v: any) => (v == null ? '' : String(Math.round(v)));
  const [desde, setDesde] = useState(todayLocal());
  const [obj, setObj] = useState<Objs>({ kcal_obj: n(plan?.kcal_obj), prot_g: n(plan?.prot_g), carb_g: n(plan?.carb_g), grasa_g: n(plan?.grasa_g) });
  const [conEntreno, setConEntreno] = useState(!!plan?.obj_entreno?.kcal_obj);
  const [objE, setObjE] = useState<Objs>({ kcal_obj: n(plan?.obj_entreno?.kcal_obj), prot_g: n(plan?.obj_entreno?.prot_g), carb_g: n(plan?.obj_entreno?.carb_g), grasa_g: n(plan?.obj_entreno?.grasa_g) });
  const [guia, setGuia] = useState(plan?.guia || '');
  const [comidas, setComidas] = useState<ComidaPlan[]>(plan?.comidas?.length ? plan.comidas : []);
  const [calc, setCalc] = useState(false);
  const [datos, setDatos] = useState({ peso: String(perfil?.respuestas?.peso ?? ''), altura: String(perfil?.respuestas?.altura ?? ''), edad: String(perfil?.respuestas?.edad ?? ''), sexo: perfil?.respuestas?.sexo ?? 'masculino', actividad: 1.55 });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const [templates,setTemplates]=useState<any[]>([]);
  const [templateName,setTemplateName]=useState('');
  const [templateSaving,setTemplateSaving]=useState(false);
  useEffect(()=>{fitApi('nutrition/templates').then(d=>setTemplates(d.templates)).catch(e=>setError(mensajeError(e)));},[]);
  function useTemplate(id:string){const t=templates.find(x=>String(x.id)===id)?.data;if(!t)return;setObj({kcal_obj:n(t.kcal_obj),prot_g:n(t.prot_g),carb_g:n(t.carb_g),grasa_g:n(t.grasa_g)});setObjE({kcal_obj:n(t.obj_entreno?.kcal_obj),prot_g:n(t.obj_entreno?.prot_g),carb_g:n(t.obj_entreno?.carb_g),grasa_g:n(t.obj_entreno?.grasa_g)});setConEntreno(!!t.obj_entreno);setGuia(t.guia);setComidas(t.comidas);}
  async function saveTemplate(){setTemplateSaving(true);setError('');try{const d=await fitApi('nutrition/templates','POST',{name:templateName,data:{...obj,obj_entreno:conEntreno?objE:null,guia,comidas}});setTemplates(xs=>[...xs,d.template]);setTemplateName('');}catch(e){setError(mensajeError(e));}finally{setTemplateSaving(false);}}
  const gasto = gastoEnergetico({ peso: Number(datos.peso), altura: Number(datos.altura), edad: Number(datos.edad), sexo: datos.sexo, actividad: Number(datos.actividad) });
  const numero = (v: string) => (v === '' ? null : Number(v));
  const cambiarComida = (i: number, c: Partial<ComidaPlan>) => setComidas(xs => xs.map((x, j) => j === i ? { ...x, ...c } : x));

  async function guardar() {
    setGuardando(true); setError('');
    try {
      await fitApi('nutrition', 'POST', {
        type: 'plan', student_id: studentId, desde, guia,
        kcal_obj: numero(obj.kcal_obj), prot_g: numero(obj.prot_g), carb_g: numero(obj.carb_g), grasa_g: numero(obj.grasa_g),
        obj_entreno: conEntreno ? { kcal_obj: numero(objE.kcal_obj), prot_g: numero(objE.prot_g), carb_g: numero(objE.carb_g), grasa_g: numero(objE.grasa_g) } : null,
        comidas: comidas.filter(c => c.titulo.trim()).map(c => ({ ...c, alternativas: c.alternativas.map(a => a.trim()).filter(Boolean) })),
      });
      onGuardado();
    } catch (e) { setError(mensajeError(e)); setGuardando(false); }
  }

  return (
    <section className="fx-card nu-editor">
      <h3>Plan de alimentación</h3>
      <details className="fx-card"><summary>Plantillas reutilizables</summary><p className="fx-nota">Cargá una plantilla, ajustala para este alumno y guardá el plan.</p><label className="fx-campo">Usar plantilla<select value="" onChange={e=>useTemplate(e.target.value)}><option value="">Seleccionar…</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label className="fx-campo">Guardar este plan como plantilla<input value={templateName} maxLength={150} onChange={e=>setTemplateName(e.target.value)}/></label><button className="btn-ghost" type="button" disabled={!templateName.trim()||templateSaving} onClick={()=>void saveTemplate()}>{templateSaving?'Guardando…':'Guardar plantilla'}</button></details>
      <label className="fx-campo">Vigente desde<input type="date" value={desde} onChange={e => setDesde(e.target.value)} /></label>

      <div className="fx-fila-titulo"><span className="fx-label">Objetivo diario (opcional: sin números es una guía cualitativa)</span>
        <button type="button" className="btn-ghost" onClick={() => setCalc(c => !c)}><Calculator size={14} /> Calculadora</button></div>
      {calc && (
        <div className="nu-calc">
          <div className="fx-grid-4">
            <label className="fx-campo">Peso (kg)<input type="number" value={datos.peso} onChange={e => setDatos({ ...datos, peso: e.target.value })} /></label>
            <label className="fx-campo">Altura (cm)<input type="number" value={datos.altura} onChange={e => setDatos({ ...datos, altura: e.target.value })} /></label>
            <label className="fx-campo">Edad<input type="number" value={datos.edad} onChange={e => setDatos({ ...datos, edad: e.target.value })} /></label>
            <label className="fx-campo">Sexo<select value={datos.sexo} onChange={e => setDatos({ ...datos, sexo: e.target.value })}><option value="masculino">Masculino</option><option value="femenino">Femenino</option></select></label>
          </div>
          <label className="fx-campo">Actividad<select value={datos.actividad} onChange={e => setDatos({ ...datos, actividad: Number(e.target.value) })}>{FACTORES_ACTIVIDAD.map(([f, l]) => <option key={f} value={f}>{l} (×{f})</option>)}</select></label>
          {gasto ? (
            <p>Reposo: <strong>{gasto.reposo} kcal</strong> · Mantenimiento: <strong>{gasto.total} kcal</strong>{' '}
              <button type="button" className="btn-outline-blue" onClick={() => setObj({ ...obj, kcal_obj: String(gasto.total) })}>Usar como objetivo</button></p>
          ) : <p className="fx-nota">Completá peso, altura y edad (Mifflin–St Jeor).</p>}
        </div>
      )}
      {camposObjetivos(obj, setObj)}
      <label className="fx-toggle"><input type="checkbox" checked={conEntreno} onChange={e => setConEntreno(e.target.checked)} /> Objetivo distinto los días de entrenamiento</label>
      {conEntreno && camposObjetivos(objE, setObjE)}

      <label className="fx-campo">Indicaciones generales<textarea className="fx-textarea" rows={4} value={guia} maxLength={5000} onChange={e => setGuia(e.target.value)} placeholder="Ej.: priorizar proteína en cada comida, 2 L de agua, evitar ultraprocesados…" /></label>

      <span className="fx-label">Comidas</span>
      {comidas.map((c, i) => (
        <div key={i} className="nu-editor-comida">
          <div className="fx-grid-2">
            <label className="fx-campo">Momento<select value={c.momento} onChange={e => cambiarComida(i, { momento: e.target.value as Momento })}>{MOMENTOS.map(m => <option key={m} value={m}>{ETIQUETA_MOMENTO[m]}</option>)}</select></label>
            <label className="fx-campo">Título<input value={c.titulo} onChange={e => cambiarComida(i, { titulo: e.target.value })} placeholder="Ej.: Pollo con arroz y ensalada" /></label>
          </div>
          <label className="fx-campo">Descripción<textarea className="fx-textarea" rows={2} value={c.descripcion} onChange={e => cambiarComida(i, { descripcion: e.target.value })} /></label>
          <label className="fx-campo">Porciones<input value={c.porciones} onChange={e => cambiarComida(i, { porciones: e.target.value })} placeholder="Ej.: 150 g de pollo, 1 taza de arroz" /></label>
          <label className="fx-campo">Alternativas (una por línea)<textarea className="fx-textarea" rows={2} value={c.alternativas.join('\n')} onChange={e => cambiarComida(i, { alternativas: e.target.value.split('\n') })} /></label>
          <fieldset><legend>Ingredientes para la lista de compras</legend>{(c.ingredientes || []).map((ing,j) => <div key={j} className="fx-grid-4"><label className="fx-campo">Ingrediente<input value={ing.nombre} onChange={e => cambiarComida(i,{ingredientes:c.ingredientes!.map((x,k)=>k===j?{...x,nombre:e.target.value}:x)})}/></label><label className="fx-campo">Cantidad<input type="number" min="0" step="any" value={ing.cantidad || ''} onChange={e => cambiarComida(i,{ingredientes:c.ingredientes!.map((x,k)=>k===j?{...x,cantidad:Number(e.target.value)}:x)})}/></label><label className="fx-campo">Unidad<input value={ing.unidad} placeholder="g, ml, unidades" onChange={e => cambiarComida(i,{ingredientes:c.ingredientes!.map((x,k)=>k===j?{...x,unidad:e.target.value}:x)})}/></label><button type="button" className="btn-ghost" onClick={()=>cambiarComida(i,{ingredientes:c.ingredientes!.filter((_,k)=>k!==j)})}>Quitar ingrediente</button></div>)}<button type="button" className="btn-ghost" onClick={()=>cambiarComida(i,{ingredientes:[...(c.ingredientes||[]),{nombre:'',cantidad:0,unidad:'g'}]})}>Agregar ingrediente</button></fieldset>
          <button type="button" className="btn-danger" onClick={() => setComidas(xs => xs.filter((_, j) => j !== i))}>Quitar comida</button>
        </div>
      ))}
      <button type="button" className="btn-outline-blue" onClick={() => setComidas(xs => [...xs, comidaVacia()])}><Plus size={14} /> Agregar comida</button>

      {error && <p role="alert" className="fx-error">{error}</p>}
      <div className="fx-acciones">
        <button type="button" className="btn-ghost" onClick={onCancelar}>Cancelar</button>
        <button type="button" className="fx-cta" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar plan'}</button>
      </div>
    </section>
  );
}

function ShoppingList({plans,date}:{plans:any[];date:string}) {
  const result=listaCompras(plans.map(p=>({...p,hasta:null})),lunesDe(date));
  return <details className="fx-card"><summary>Lista de compras semanal</summary><p className="fx-nota">Ingredientes para {result.dias} días según tu plan.</p>{result.items.map((i,n)=><label className="fx-campo" key={date+'-'+n}><span><input type="checkbox"/> {i.nombre}: {i.cantidad} {i.unidad}</span></label>)}{result.pendientes.length>0&&<p>Faltan cantidades de ingredientes en: {result.pendientes.join(', ')}.</p>}{!result.dias&&<p>Tu profesor todavía no asignó un plan para esta semana.</p>}</details>;
}
