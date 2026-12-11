export function leerHistorial(csv: string, unidadStrong: 'kg' | 'lb') {
  const texto = csv.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const separador = texto.split('\n', 1)[0].includes(';') ? ';' : ','
  const filas: string[][] = []
  let fila: string[] = [], valor = '', comillas = false
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (c === '"') {
      if (comillas && texto[i + 1] === '"') { valor += '"'; i++ }
      else comillas = !comillas
    } else if (!comillas && c === separador) { fila.push(valor.trim()); valor = '' }
    else if (!comillas && c === '\n') {
      fila.push(valor.trim()); if (fila.some(Boolean)) filas.push(fila)
      fila = []; valor = ''
    } else valor += c
  }
  if (comillas) throw new Error('Hay comillas sin cerrar en el CSV.')
  fila.push(valor.trim()); if (fila.some(Boolean)) filas.push(fila)
  const cols = (filas.shift() ?? []).map(c => c.toLowerCase())
  const hevy = cols.includes('start_time'), origen = hevy ? 'Hevy' : 'Strong'
  const necesarias = hevy ? ['title','start_time','exercise_title','reps','set_index'] : ['date','workout name','exercise name','reps','set order']
  if (!necesarias.every(c => cols.includes(c))) throw new Error('El archivo debe ser una exportación de entrenamientos de Hevy o Strong.')
  type Serie = { ejercicio: string; reps: number; kg: number; tipo: string; segundos: number; distancia: string; rpe: string; nota: string }
  const sesiones = new Map<string, { clave: string; titulo: string; fecha: string; series: Serie[] }>()
  for (const [i, f] of filas.entries()) {
    const campo = (k: string) => f[cols.indexOf(k)] ?? ''
    const error = () => new Error(`Revisá la fila ${i + 2}: fecha, ejercicio o valores inválidos.`)
    const titulo = campo(hevy ? 'title' : 'workout name'), inicio = campo(hevy ? 'start_time' : 'date')
    const ejercicio = campo(hevy ? 'exercise_title' : 'exercise name')
    if (!inicio || !titulo || titulo.length > 150 || !ejercicio || ejercicio.length > 200 || f.length !== cols.length) throw error()
    let fecha = inicio.match(/^\d{4}-\d\d-\d\d/)?.[0]
    if (!fecha) {
      const canon = inicio.replace(/\b(ene|abr|ago|dic|sept)\.?\b/gi, m => ({ene:'Jan',abr:'Apr',ago:'Aug',dic:'Dec',sept:'Sep'})[m.toLowerCase()] || m)
      const d = new Date(canon)
      if (isNaN(d.getTime())) throw error()
      fecha = [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
    }
    const valid = new Date(fecha + 'T12:00:00Z')
    if (isNaN(valid.getTime()) || valid.toISOString().slice(0,10) !== fecha) throw error()
    const numero = (v: string) => { const n = Number(v.replace(',', '.')); if (!Number.isFinite(n) || n < 0 || n > 1000000) throw error(); return n }
    const reps = numero(campo('reps'))
    if (!Number.isInteger(reps)) throw error()
    const lbs = hevy ? !cols.includes('weight_kg') && cols.includes('weight_lbs') : /^(lbs?|pounds?)$/i.test(campo('weight unit') || unidadStrong)
    if (campo('rpe') && (numero(campo('rpe')) > 10)) throw error()
    const kg = numero(campo(hevy ? (lbs ? 'weight_lbs' : 'weight_kg') : 'weight')) * (lbs ? 0.45359237 : 1)
    const clave = JSON.stringify([origen, inicio, titulo])
    const sesion = sesiones.get(clave) ?? { clave, titulo, fecha, series: [] }
    const tipo = ({ warmup:'aproximacion', dropset:'drop', failure:'al_fallo', W:'aproximacion', D:'drop', F:'al_fallo' } as Record<string,string>)[campo(hevy ? 'set_type' : 'set order')] || 'efectiva'
    const distancia = hevy ? (campo('distance_km') ? campo('distance_km')+' km' : campo('distance_miles') && campo('distance_miles')+' mi') : campo('distance')
    sesion.series.push({ ejercicio, reps, kg, tipo, segundos: numero(campo(hevy ? 'duration_seconds' : 'seconds')), distancia, rpe: campo('rpe').replace(',', '.'), nota: campo(hevy ? 'exercise_notes' : 'notes') })
    sesiones.set(clave, sesion)
  }
  if (!sesiones.size) throw new Error('El archivo no contiene entrenamientos.')
  return { origen, sesiones: Array.from(sesiones.values()), series: filas.length }
}
