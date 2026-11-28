'use client'
import { useState } from 'react'
import { gastoEnergetico } from '@/lib/fitness/energia'

export default function CalculadoraEnergia({ onAplicar }: { onAplicar: (kcal: string) => void }) {
  const [datos, setDatos] = useState({ peso: '', altura: '', edad: '', sexo: '', actividad: '1.2' })
  const resultado = gastoEnergetico({ peso: Number(datos.peso), altura: Number(datos.altura), edad: Number(datos.edad), sexo: datos.sexo as 'masculino' | 'femenino', actividad: Number(datos.actividad) })
  return <fieldset className="fit-form"><legend>Calcular gasto calórico diario</legend>
    <p className="fit-nota">Estimación para adultos con Mifflin–St Jeor. El gasto en reposo se multiplica por el factor de actividad elegido; el resultado es una referencia de mantenimiento que podés ajustar al definir el objetivo.</p>
    <div className="fit-filters">{([['peso', 'Peso (kg)', 25, 400], ['altura', 'Altura (cm)', 100, 250], ['edad', 'Edad (años)', 18, 100]] as const).map(([k, label, min, max]) => <label key={k}>{label}<input type="number" min={min} max={max} step={k === 'edad' ? 1 : 0.1} value={datos[k]} onChange={e => setDatos({ ...datos, [k]: e.target.value })} /></label>)}</div>
    <div className="fit-filters"><label>Sexo usado en la fórmula<select value={datos.sexo} onChange={e => setDatos({ ...datos, sexo: e.target.value })}><option value="">Seleccionar</option><option value="masculino">Masculino</option><option value="femenino">Femenino</option></select></label>
      <label>Actividad habitual<select value={datos.actividad} onChange={e => setDatos({ ...datos, actividad: e.target.value })}><option value="1.2">Sedentaria · 1,2</option><option value="1.375">Ligera · 1,375</option><option value="1.55">Moderada · 1,55</option><option value="1.725">Alta · 1,725</option><option value="1.9">Muy alta · 1,9</option></select></label></div>
    {resultado ? <><p role="status">Gasto en reposo: <strong>{resultado.reposo} kcal/día</strong> · Gasto diario estimado: <strong>{resultado.total} kcal/día</strong></p><button type="button" onClick={() => onAplicar(String(resultado.total))}>Usar mantenimiento como objetivo</button></> : <p className="fit-nota">Completá peso, altura, edad adulta y sexo para calcular.</p>}
    <a href="https://pubmed.ncbi.nlm.nih.gov/2305711/" target="_blank" rel="noreferrer">Fuente de la fórmula</a>
  </fieldset>
}
