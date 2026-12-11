// Adaptador de Liftonic para el módulo Técnica. Es el único archivo de esta
// carpeta que cambia entre Liftonic y Wellness Fitness: el resto se mantiene
// igual en los dos repos.

import { fitApi } from '@/components/fit/api'
export { mensajeError } from '@/components/fit/api'

/** En Liftonic el alumno es un users.id (UUID). */
export type IdAlumno = string

const delAlumno = (alumno?: IdAlumno) => alumno ? `?student_id=${encodeURIComponent(alumno)}` : ''

export const apiTecnica = {
  listar: async <T>(alumno?: IdAlumno) => fitApi<{ analisis: T[] }>(`tecnica${delAlumno(alumno)}`),
  ver: async <T>(id: number) => fitApi<{ analisis: T }>(`tecnica?id=${id}`),
  guardar: (datos: object, alumno?: IdAlumno) => fitApi('tecnica', 'POST', { ...datos, student_id: alumno }),
  borrar: (id: number) => fitApi(`tecnica?id=${id}`, 'DELETE'),
}
