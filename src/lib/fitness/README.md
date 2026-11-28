# Funciones de entrenamiento de Liftonic

Liftonic conserva sus pantallas, navegación y tema. Las rutas antiguas /fitness redirigen al panel original. No se modifica Wellness.

Profesor: gestión única de alumnos, rutinas semanales, planificación por fechas y bloques, plantillas, programas por fases, cuestionarios y biblioteca. La ficha del alumno reúne calendario, historial, evaluaciones, tests RM, carga, nutrición, bienestar y chat.

Alumno: la pestaña Entreno abre la sesión asignada; si no hay sesión usa su rutina semanal existente. El calendario permite abrir sesiones, y el progreso conserva el historial anterior. La nutrición nativa incluye códigos de barras e ingredientes para compras.

users y NextAuth son la autoridad de identidad. Las claves numéricas adaptan internamente las funciones de planificación. setup.ts aplica migraciones aditivas versionadas y sincroniza alumnos y ejercicios. La migración 2 agrega un trigger transaccional: cada sesión terminada actualiza una única fila de workout_logs. Los reintentos no duplican historial. Calendario, asistencia y nutrición leen el mismo registro. El cálculo de carga incorpora registros anteriores con series numéricas identificables; no inventa fechas, series ni RIR faltantes.

Los registros anteriores no se eliminan. Las rutinas semanales mantienen su formato porque no indican fechas concretas para cada sesión. Chat, hábitos, bienestar y nutrición conservan sus tablas originales.

Validación: npm run typecheck; npm run test:fitness; node tests/fitness-browser.mjs; node tests/fitness-native-browser.mjs; npm run build. Los tests usan datos temporales y APIs simuladas. Los servicios de IA, carga multimedia y notificaciones requieren sus credenciales configuradas.
