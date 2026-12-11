type Identidad = { rol: string; producto?: string }

export function esFitness(s: Identidad | null | undefined): boolean {
  return s?.producto === 'fitness' && ['profe_fit', 'cliente_fit', 'gym_admin'].includes(s.rol)
}

export function inicioDe(s: Identidad): string {
  if (s.rol === 'master_admin') return '/master'
  if (esFitness(s)) return s.rol === 'profe_fit' ? '/dashboard/profesor' : s.rol === 'gym_admin' ? '/fit/gym' : '/dashboard/alumno'
  if (s.producto === 'fitness') return '/login'
  if (s.rol === 'admin' || s.rol === 'coach') return '/coach'
  if (s.rol === 'fisio') return '/fisio'
  return s.rol === 'jugador' ? '/player' : '/login'
}

const dentro = (path: string, base: string) => path === base || path.startsWith(base + '/')

// Cada API nueva se habilita acá de forma explícita: agregar un handler no lo publica.
export function permisoFitness(s: Identidad, path: string, method = 'GET'): boolean | null {
  path = path.replace(/\/$/, '')
  const rutaFit = dentro(path, '/fit') || dentro(path, '/api/fitness')
  if (s.rol === 'master_admin' && rutaFit) {
    return ['/api/fitness/master/profes', '/api/fitness/master/mapeo', '/api/fitness/master/ia', '/api/fitness/master/planes', '/api/fitness/master/gimnasios', '/api/fitness/master/liftonic', '/api/fitness/master/objetivos'].includes(path) && ['GET', 'POST', 'PATCH'].includes(method)
  }
  if (!esFitness(s)) return rutaFit || s.producto === 'fitness' || ['profe_fit', 'cliente_fit', 'gym_admin'].includes(s.rol) ? false : null
  if (dentro(path, inicioDe(s))) return method === 'GET'
  // El gimnasio solo mira su resumen: ninguna API de profes o clientes, ni de lectura.
  if (s.rol === 'gym_admin') return (['/api/fitness/gym/resumen', '/api/fitness/me'].includes(path) && method === 'GET') || (path === '/api/auth/logout' && method === 'POST')
  if (path === '/api/fitness/me') return method === 'GET'
  if (path === '/api/fitness/clientes') return s.rol === 'profe_fit' ? ['GET', 'POST', 'PATCH', 'DELETE'].includes(method) : method === 'GET'
  if (path === '/api/fitness/planes-clientes') return method === 'GET' || (s.rol === 'profe_fit' && ['PATCH', 'POST'].includes(method))
  if (path === '/api/fitness/asistente') return s.rol === 'profe_fit' && method === 'POST'
  if (path === '/api/fitness/importar') return method === 'POST'
  if (path === '/api/fitness/pausas') return ['GET', 'POST', 'DELETE'].includes(method)
  if (path === '/api/fitness/anamnesis') return ['GET', 'POST'].includes(method)
  if (path === '/api/fitness/sesiones') return s.rol === 'profe_fit' ? ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method) : method === 'GET'
  if (path === '/api/fitness/sesiones/copiar') return s.rol === 'profe_fit' && method === 'POST'
  if (path === '/api/fitness/sesiones/recientes') return s.rol === 'profe_fit' && method === 'GET'
  if (path === '/api/fitness/plantillas') return s.rol === 'profe_fit' && ['GET', 'POST', 'PUT', 'DELETE'].includes(method)
  // Programas por fases: solo el profe (el cliente ve las sesiones que genera en su calendario).
  if (path === '/api/fitness/programas') return s.rol === 'profe_fit' && ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(method)
  if (path === '/api/fitness/entreno') return s.rol === 'cliente_fit' && ['GET', 'POST'].includes(method)
  // "Máquina ocupada": el alumno ve alternativas y cambia el ejercicio solo en su sesión de hoy.
  if (path === '/api/fitness/entreno/alternativas') return s.rol === 'cliente_fit' && method === 'GET'
  if (path === '/api/fitness/entreno/reemplazo') return s.rol === 'cliente_fit' && ['POST', 'DELETE'].includes(method)
  if (path === '/api/fitness/descanso') return s.rol === 'cliente_fit' && ['POST', 'DELETE'].includes(method)
  if (path === '/api/fitness/progreso') return method === 'GET'
  if (path === '/api/fitness/mensajes') return ['GET', 'POST'].includes(method)
  if (path === '/api/fitness/habitos') return method === 'GET' || (s.rol === 'cliente_fit' && method === 'POST')
  // Readiness y bodychart: el cliente hace su check-in, el profe lo mira.
  if (path === '/api/fitness/bienestar') return method === 'GET' || (s.rol === 'cliente_fit' && method === 'POST')
  // Cuestionarios: el profe los arma y los envía; el cliente ve los suyos y los responde.
  if (path === '/api/fitness/cuestionarios') return s.rol === 'profe_fit' ? ['GET', 'POST', 'PUT', 'DELETE'].includes(method) : ['GET', 'PATCH'].includes(method)
  if (path === '/api/fitness/nutricion/compras') return method === 'GET'
  if (path === '/api/fitness/notificaciones') return ['GET', 'PUT'].includes(method)
  if (path === '/api/fitness/carga') return s.rol === 'profe_fit' && method === 'GET'
  if (path === '/api/fitness/evaluaciones') return s.rol === 'profe_fit' ? ['GET', 'POST', 'PATCH', 'DELETE'].includes(method) : method === 'GET'
  if (path === '/api/fitness/capacidad') return s.rol === 'profe_fit' && ['GET', 'PUT'].includes(method)
  // Test de RM: el profe lo asigna y lo administra; el cliente lo ve y carga sus repeticiones.
  if (path === '/api/fitness/tests-rm') return s.rol === 'profe_fit' ? ['GET', 'POST', 'PATCH', 'DELETE'].includes(method) : ['GET', 'PATCH'].includes(method)
  if (path === '/api/fitness/alimentos') return method === 'GET'
  if (path === '/api/fitness/nutricion/plan') return s.rol === 'profe_fit' ? ['GET', 'POST'].includes(method) : method === 'GET'
  if (path === '/api/fitness/nutricion/plantillas') return s.rol === 'profe_fit' && ['GET', 'POST', 'DELETE'].includes(method)
  if (path === '/api/fitness/nutricion/registros') return s.rol === 'cliente_fit' ? ['GET', 'POST', 'PATCH', 'DELETE'].includes(method) : method === 'GET'
  // Test de nutrición: lo hace el cliente (o el profe por él) y ambos lo ven.
  if (path === '/api/fitness/nutricion/perfil') return ['GET', 'PUT'].includes(method)
  // Pasos: los carga el cliente; el profe los ve.
  if (path === '/api/fitness/nutricion/pasos') return s.rol === 'cliente_fit' ? ['GET', 'PUT', 'DELETE'].includes(method) : method === 'GET'
  // Foto con IA: la usa el cliente; el profe ve y cambia a qué clientes se la habilita.
  if (path === '/api/fitness/nutricion/foto') return s.rol === 'cliente_fit' ? ['GET', 'POST'].includes(method) : ['GET', 'PATCH'].includes(method)
  if (path === '/api/fitness/nutricion/texto') return s.rol === 'cliente_fit' && method === 'POST'
  if (path === '/api/fitness/nutricion/semana') return s.rol === 'profe_fit' && method === 'GET'
  if (path === '/api/fitness/ejercicios') return s.rol === 'profe_fit' && ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
  // Biblioteca de imágenes (ruta histórica): catálogo e importación del profe.
  if (path === '/api/fitness/biblioteca-gif') return s.rol === 'profe_fit' && ['GET', 'POST'].includes(method)
  if (path === '/api/fitness/videos/firmar') return s.rol === 'profe_fit' && method === 'POST'
  if (path === '/api/auth/logout') return method === 'POST'
  if (path === '/api/push/subscribe') return ['GET', 'POST', 'DELETE'].includes(method)
  if (path === '/api/push/preferences') return ['GET', 'PUT'].includes(method)
  return false
}
