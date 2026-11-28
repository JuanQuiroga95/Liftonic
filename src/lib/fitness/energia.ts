export type DatosEnergia = { peso: number; altura: number; edad: number; sexo: 'masculino' | 'femenino'; actividad: number }

// Mifflin–St Jeor (1990), versión simplificada: https://pubmed.ncbi.nlm.nih.gov/2305711/
export function gastoEnergetico(d: DatosEnergia) {
  if (![d.peso, d.altura, d.edad, d.actividad].every(Number.isFinite) || d.peso < 25 || d.peso > 400 || d.altura < 100 || d.altura > 250 || d.edad < 18 || d.edad > 100 || d.actividad < 1.2 || d.actividad > 2.4 || !['masculino', 'femenino'].includes(d.sexo)) return null
  const reposo = 10 * d.peso + 6.25 * d.altura - 5 * d.edad + (d.sexo === 'masculino' ? 5 : -161)
  return { reposo: Math.round(reposo), total: Math.round(reposo * d.actividad) }
}
