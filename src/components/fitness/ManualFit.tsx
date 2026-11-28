'use client'
import { useMemo, useState } from 'react'

// El manual de la app: para qué sirve cada pantalla y cómo se usa. Es texto fijo
// en el repo (no consulta nada); hay uno para el profe y otro para el cliente.

type Tema = { titulo: string; para: string; pasos?: string[]; tips?: string[] }
type Seccion = { icono: string; nombre: string; temas: Tema[] }

const PROFE: Seccion[] = [
  { icono: '🧭', nombre: 'Cómo está armada la app', temas: [
    { titulo: 'El recorrido de punta a punta', para: 'La idea general: das de alta al cliente, le armás el entrenamiento (sesión por sesión o con un programa por fases), él entrena desde el celu y vos seguís cómo viene.', pasos: [
      'Alumnos: creás al alumno y le pedís que complete la anamnesis.',
      'Biblioteca: tenés los ejercicios, las rutinas maestras y los programas por fases que reutilizás.',
      'Calendario o Programa: le cargás las sesiones en el calendario del cliente.',
      'El cliente entrena en «Hoy»: hace el check-in, registra series y cierra la sesión.',
      'Volvés a la ficha: Carga, Progreso, Bienestar y Evaluaciones te muestran cómo responde.',
    ] },
    { titulo: 'Las pestañas de arriba', para: 'Alumnos (fichas y alertas), Calendario (sesiones de todos o de uno), Biblioteca (ejercicios, plantillas y programas), Cuestionarios y Ayuda.' },
  ] },
  { icono: '👥', nombre: 'Clientes', temas: [
    { titulo: 'La lista y las alertas', para: 'Es tu tablero: ves a todos tus clientes y a quién conviene contactar.', tips: [
      'Semáforo de readiness: el color sale del último check-in de los últimos 3 días. Si marcó dolor, también aparece la alerta.',
      '«Clientes para contactar» junta tres motivos: no entrena o no cumple lo planificado, rinde menos en los mismos ejercicios, o lleva varias semanas seguidas muy cerca de su RM en un ejercicio (conviene planificar una descarga).',
      'Evaluaciones pendientes de revisar esta semana: las que cargó y todavía no marcaste como revisadas.',
      'Capacidad máxima: es un dato tuyo para planificar cuántos clientes podés llevar. No impide sumar más.',
    ] },
    { titulo: 'La ficha del cliente', para: 'Al tocar un cliente se abre su ficha, con una pestaña para cada cosa.', tips: [
      'Resumen: objetivo, cumplimiento de los últimos 7 días, último entreno, lesiones, notas privadas (solo las ves vos) y el informe de evolución.',
      'Bienestar: cómo viene llegando (readiness en el tiempo) y el mapa de molestias. La línea de tiempo del cuerpo se puede reproducir para ver cómo apareció, creció o se fue una molestia.',
      'Programa: el programa por fases asignado (más abajo está explicado en detalle).',
      'Calendario: sus sesiones, para crear, editar, mover o copiar.',
      'Carga: volumen semanal por grupo muscular, cuadro por ejercicio, lo que más le costó y la evolución del 1RM estimado.',
      'Evaluaciones, Progreso, Nutrición, Hábitos, Chat y Anamnesis: cada uno tiene su sección en este manual.',
    ] },
    { titulo: 'Informe de evolución', para: 'Desde el Resumen armás un PDF con fotos antes/después, medidas, fuerza, adherencia y bienestar, listo para mandarle.', pasos: [
      'Tocá «Informe de evolución» y elegí el período.',
      'Imprimilo o guardalo como PDF. El botón de WhatsApp abre el chat con el resumen ya escrito.',
    ] },
  ] },
  { icono: '🎯', nombre: 'Programas por fases', temas: [
    { titulo: '¿Para qué sirve?', para: 'Para planificar un bloque entero de semanas o meses (un mesociclo) y que todas las sesiones se carguen solas en el calendario del cliente, con la progresión de carga ya calculada. No tenés que armar sesión por sesión. El Calendario sirve para tocar sesiones sueltas; el Programa, para planificar el bloque completo.' },
    { titulo: 'Cómo se arma', para: 'Se arma en Biblioteca → Programas por fases.', pasos: [
      'Creá uno nuevo o copiá uno de la galería de programas listos y ajustalo.',
      'Sumá fases (hasta 8), por ejemplo Adaptación → Hipertrofia → Fuerza. Cada fase tiene nombre, objetivo, color y cuántas semanas dura (1 a 16).',
      'En cada fase elegí qué sesión va cada día de la semana. Podés usar tus rutinas maestras.',
      'Progresión semanal (%): cuánto suben los kg y el %1RM cada semana. Puede ser 0 o negativa.',
      'Semana de descarga: si la marcás, la última semana de la fase baja la carga un 15 % y saca una serie por ejercicio.',
      'Mientras lo armás ves la línea de tiempo y la curva de periodización en vivo.',
    ] },
    { titulo: 'Asignarlo a un cliente', para: 'Se asigna desde la ficha del cliente → pestaña Programa.', pasos: [
      'Elegí el programa y la fecha de inicio.',
      'La app genera todas las sesiones en su calendario y te dice cuántas cargó.',
      'Ahí mismo ves la línea de tiempo con la marca de «hoy», la fase actual y el estado (en curso, completado o cancelado).',
    ], tips: [
      'Si después editás o borrás el programa en la biblioteca, lo ya asignado a clientes no cambia.',
      'El cliente no ve el programa como tal: ve las sesiones que le aparecen en su calendario.',
    ] },
    { titulo: 'Entrenamiento vs. readaptación', para: 'Los programas pueden ser de dos tipos.', tips: [
      'Entrenamiento: se cargan todas las fases de una y la fase actual sale del calendario.',
      'Readaptación (lesiones): cada fase tiene criterios para avanzar (por ejemplo «sentadilla sin dolor»). Solo se carga la fase actual. Vas tildando los criterios y, cuando se cumplen, avanzás y se cargan las sesiones de la fase siguiente. Al terminar la última fase sale el «¡Alta!».',
    ] },
  ] },
  { icono: '📅', nombre: 'Calendario y sesiones', temas: [
    { titulo: 'El calendario', para: 'Muestra las sesiones de todos tus clientes o, si elegís uno, su calendario individual.', tips: [
      'Al tocar una sesión podés editarla o moverla, marcarla como salteada, devolverla a planificada o borrarla.',
      '«Copiar sesión»: se abre la sesión con un minicalendario «Copiar también a estos días». Tocá todos los días que quieras y guardá: cada copia es independiente, así que podés editar una sin que cambien las demás. Funciona igual con las sesiones que el cliente ya hizo: la original no se toca, y desde ahí también podés guardarla como plantilla.',
      'Cuando editás una sesión que es parte de una rutina, los cambios se aplican solo a esa. Si querés que lleguen a las siguientes, tildá la opción en los ajustes.',
      '«Copiar semanas y usar plantillas»: duplicás la semana visible, guardás un período (por ejemplo un mesociclo de 4 semanas) como plantilla o aplicás una plantilla desde una fecha de destino.',
      'Cada copia o plantilla aplicada crea sesiones independientes: si cambiás una, las demás quedan igual.',
    ] },
    { titulo: 'El constructor de sesiones', para: 'Es donde armás una sesión: arriba el nombre y el objetivo, abajo los bloques como columnas y al costado la biblioteca.', pasos: [
      'Elegí el cliente (o varios) y los días en que va la rutina con el selector de días.',
      'Arrastrá ejercicios a un bloque o tocá «+».',
      'Tocá un ejercicio para cargar sus series (reps o tiempo, kg o % del RM, descanso, RIR) y ver cómo lo va a ver el cliente.',
      'Con letras unís ejercicios en biserie, triserie o superserie.',
      'Cambiá el tipo de bloque (HIIT, Tabata, circuito, EMOM, AMRAP) y trae los tiempos típicos. El cliente lo hace con el timer integrado.',
      'Abajo de los bloques, «Carga por músculo» pinta el cuerpo según las series de trabajo de cada músculo: verde óptimo (4 a 10 en la sesión), amarillo insuficiente, rojo excesivo. Tocá un músculo y la biblioteca muestra sus ejercicios, primero los que lo trabajan como principal.',
      'Abajo de la sesión está «Guardar como plantilla» para reutilizarla.',
    ], tips: [
      'En «Carga por músculo» cada serie suma al grupo principal del ejercicio, igual que en Carga. Lo secundario se informa aparte y no pinta: si no, un press de banca pintaría tríceps y hombro como si se los hubiera entrenado directo.',
      'Si la sesión es de un solo cliente, el % del RM usa su último test de RM. Si es para varios, el % se calcula sobre el RM de cada uno.',
      'Los colores del % del RM (verde, amarillo, naranja, rojo) indican la zona de intensidad.',
    ] },
  ] },
  { icono: '📚', nombre: 'Biblioteca', temas: [
    { titulo: 'Ejercicios y videos', para: 'Tiene la biblioteca base más tus ejercicios propios.', tips: [
      'Creá ejercicios con grupo principal y secundarios, equipamiento, descripción técnica y un link de YouTube/Instagram o un video/GIF subido (hasta 200 MB).',
      'Si editás un ejercicio de la base, se guarda como tuyo y el original queda oculto solo para vos.',
    ] },
    { titulo: 'Biblioteca de imágenes', para: 'Un catálogo de fotos de ejercicios con filtros, para sumar ejercicios con imagen sin tener que buscarlas.' },
    { titulo: 'Rutinas maestras y planes nutricionales', para: 'Son tus plantillas reutilizables.', tips: [
      'Las rutinas se guardan desde el calendario (una sesión, una semana o un mesociclo) y se asignan a un cliente con fecha de inicio.',
      'Los planes nutricionales se guardan desde la ficha nutricional y se aplican a otros clientes.',
      'Cada asignación crea una copia independiente.',
    ] },
  ] },
  { icono: '📋', nombre: 'Evaluaciones y tests', temas: [
    { titulo: 'Evaluaciones', para: 'Sirven para registrar medidas, perímetros, % graso con cinta, fotos de progreso (privadas, hasta 4) y tests (salto, movilidad, 1RM real…).', tips: [
      'Las que carga el cliente quedan pendientes hasta que las marcás como revisadas.',
      '«Comparar» muestra dos evaluaciones lado a lado.',
      'El % graso con cinta es una estimación (±3–4 puntos): sirve para seguir la tendencia midiendo siempre igual.',
    ] },
    { titulo: 'Tests de RM', para: 'Vos asignás el ejercicio y el peso, el cliente carga las repeticiones logradas y la app estima su RM. Ese RM es el que usan las sesiones con cargas por %.' },
  ] },
  { icono: '🥗', nombre: 'Nutrición', temas: [
    { titulo: 'El plan del cliente', para: 'En la ficha → Nutrición armás su plan alimentario.', tips: [
      'Podés partir del test de nutrición del cliente o de la calculadora de energía, y después ajustar.',
      'Objetivos de día de entreno y de descanso: se aplican solos según si ese día hay sesión.',
      'Cargás comidas con porciones en medidas caseras, alternativas e ingredientes para la lista de compras.',
      'Elegís si el cliente puede escanear platos y registrar escribiendo con IA (tiene costo por uso).',
      'Si el cliente es menor de edad, ve el plan como guía, sin calorías ni macros.',
    ] },
    { titulo: 'Lo que registra el cliente', para: 'Ves su diario de comidas y la semana de comida y entrenamiento. Es una estimación: un día sin registro no significa que no comió.' },
  ] },
  { icono: '💬', nombre: 'Comunicación', temas: [
    { titulo: 'Chat', para: 'Es una conversación privada con cada cliente sobre su entrenamiento y alimentación. Se muestran los últimos 100 mensajes.' },
    { titulo: 'Cuestionarios', para: 'Los armás con la vista del celular al lado, tal cual la ve el cliente. Los mandás y después leés las respuestas pregunta por pregunta. Al cliente le aparecen en «Hoy», una pregunta por pantalla.' },
    { titulo: 'Avisos', para: 'Desde Ayuda podés activar los avisos en este dispositivo, por ejemplo cuando un alumno termina una sesión.' },
  ] },
]

const CLIENTE: Seccion[] = [
  { icono: '⚡', nombre: 'Hoy: entrenar', temas: [
    { titulo: 'Cómo es un entreno', para: 'En «Hoy» está la sesión que te armó tu profe para hoy.', pasos: [
      'Check-in (10 segundos): contás cómo llegás y, si te duele algo, tocás en el dibujo dónde. Te muestra tu readiness y qué conviene hacer hoy.',
      'Entrená: cada ejercicio tiene su video o imagen, las series y los kilos. Registrá lo que hiciste en cada serie.',
      'Descansos: el contador te avisa con pitido y vibración. Si la app queda en segundo plano, te llega una notificación.',
      'Bloques por tiempo (HIIT, Tabata, EMOM…): dale play al timer y te va contando trabajo y descanso.',
      'Al terminar contás cómo te fue y el esfuerzo (RPE). Ves tu progreso, tus récords y lo que sumaste a tu rango.',
    ], tips: [
      'Sin señal en el gimnasio igual podés entrenar: la sesión queda guardada en el celu y se envía sola cuando vuelve la señal.',
      'Si tu profe te mandó un cuestionario, también aparece acá.',
    ] },
    { titulo: 'Hidratación y descanso', para: 'Abajo de «Hoy» cargás los vasos de agua (250 ml) y, si querés, las horas de sueño. Tu profe lo ve para entender cómo venís.' },
  ] },
  { icono: '📅', nombre: 'Calendario', temas: [
    { titulo: 'Tus sesiones', para: 'Ves todas las sesiones que te cargó tu profe. Si te salteaste una (por ejemplo la de ayer), la abrís desde acá y la hacés.' },
  ] },
  { icono: '📈', nombre: 'Progreso', temas: [
    { titulo: 'Qué vas a ver', para: 'Aparece con tu primera sesión completa: tu racha, los kilos totales, tu rango, las medallas y tus marcas personales (PRs). Podés compartir tu progreso como imagen para historias.' },
  ] },
  { icono: '🥗', nombre: 'Nutrición', temas: [
    { titulo: 'Tu diario de comidas', para: 'Arriba está la semana, después las barras de macros y cada comida con lo que cargaste.', tips: [
      'La primera vez hacés un test de 1 minuto (peso, edad, actividad, comidas) que calcula tu objetivo. Si tu profe te armó un plan, manda el de tu profe.',
      'Para cargar: buscá el alimento, escaneá el código de barras o, si tu profe lo habilitó, sacale una foto al plato o escribí/dictá qué comiste. Lo de la IA es una estimación: revisá cada alimento antes de guardar.',
      'El score nutricional te muestra qué tan cerca estás hoy del plan de tu profe.',
      'La lista de compras semanal sale de los ingredientes de tu plan.',
      'Los pasos son opcionales: si los copiás de Salud o Google Fit, tu objetivo se ajusta.',
    ] },
  ] },
  { icono: '💬', nombre: 'Chat y perfil', temas: [
    { titulo: 'Chat', para: 'Es una conversación privada con tu profe sobre tu entrenamiento y alimentación.' },
    { titulo: 'Perfil', para: 'Completás tu anamnesis (salud, lesiones, objetivos), activás los avisos y consultás este manual.' },
  ] },
]

const normal = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export default function ManualFit({ rol }: { rol: 'profe_fit' | 'cliente_fit' }) {
  const [q, setQ] = useState('')
  const secciones = rol === 'profe_fit' ? PROFE : CLIENTE
  // Palabra por palabra y sin tildes, sobre todo el texto del tema.
  const filtradas = useMemo(() => {
    const palabras = normal(q).split(/\s+/).filter(Boolean)
    if (!palabras.length) return secciones
    return secciones.map(s => ({ ...s, temas: s.temas.filter(t => {
      const texto = normal([s.nombre, t.titulo, t.para, ...(t.pasos || []), ...(t.tips || [])].join(' '))
      return palabras.every(p => texto.includes(p))
    }) })).filter(s => s.temas.length)
  }, [q, secciones])

  return (
    <section className="mf">
      <p className="fit-nota">{rol === 'profe_fit' ? 'Para qué sirve cada parte de la app y cómo se usa. Tocá un tema para abrirlo.' : 'Cómo usar la app para entrenar con tu profe. Tocá un tema para abrirlo.'}</p>
      <input className="mf-buscar" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar en el manual… (ej.: descarga, RM, sesiones)" aria-label="Buscar en el manual" />
      {!filtradas.length && <p className="fit-nota">No hay temas con esa búsqueda.</p>}
      {filtradas.map(s => (
        <div key={s.nombre} className="mf-seccion">
          <h2><span aria-hidden>{s.icono}</span> {s.nombre}</h2>
          {s.temas.map(t => (
            <details key={t.titulo} className="mf-tema" open={!!q.trim()}>
              <summary>{t.titulo}</summary>
              <p>{t.para}</p>
              {t.pasos && <ol>{t.pasos.map((p, i) => <li key={i}>{p}</li>)}</ol>}
              {t.tips && <ul>{t.tips.map((p, i) => <li key={i}>{p}</li>)}</ul>}
            </details>
          ))}
        </div>
      ))}
    </section>
  )
}
