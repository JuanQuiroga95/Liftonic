# Fitness de Liftonic

Integración del módulo profesor/alumno de Wellnessv1. No incluye administración de gimnasios, cobros ni vencimientos.

## Acceso

- Profesor: `/dashboard/profesor/fitness`.
- Alumno: `/dashboard/alumno/fitness`.
- Los paneles existentes incluyen un enlace a las funciones nuevas. Las rutinas y registros anteriores continúan disponibles en sus pantallas originales.

Incluye sesiones por fecha y bloques, temporizadores, registro local y reintento, plantillas, programas por fases, biblioteca multimedia, cuestionarios, evaluaciones, tests de RM, carga, informes, nutrición y seguimiento.

## Datos y autorización

`users` y NextAuth siguen siendo la autoridad de cuentas y contraseñas. `usuarios.liftonic_id` adapta las identidades UUID a las claves numéricas del módulo; nunca copia contraseñas. La creación y edición de alumnos escribe la cuenta original y el perfil Fitness en una transacción.

`setup.ts` aplica migraciones aditivas y versionadas al primer acceso autenticado. Usa bloqueo transaccional para evitar inicializaciones simultáneas. Importa la biblioteca multimedia y la anamnesis sin modificar los originales. No convierte automáticamente las rutinas antiguas en sesiones con fechas ni mezcla los historiales anteriores con las métricas nuevas: esa migración requiere resolver las fechas y la correspondencia de registros antes de activar el espacio nuevo como pantalla principal.

Las rutas verifican rol y pertenencia de cada alumno. Las funciones SQL protegen sesiones con resultados, versiones y reintentos del registro. Los datos locales del entrenamiento incluyen la identidad de la cuenta en su clave.

R2, VAPID y Gemini usan la configuración existente. Las notificaciones de descanso y de eventos están integradas; las preferencias de recordatorios programados no se exponen porque esta integración todavía no incorpora un servicio cron. El análisis de alimentos requiere proveedor configurado y habilitación por alumno.

## Verificación

- `npm run typecheck`
- `npm run test:fitness` — lógica funcional, permisos, API de RM, migraciones repetibles y puente de cuentas, con PostgreSQL temporal PGlite.
- `node tests/fitness-browser.mjs` — Chrome local, APIs simuladas: empezar, registrar una serie, recargar y continuar desde un teléfono.
- `npm run build`

Las pruebas no usan cuentas ni bases de producción. Antes de integrar en la rama principal, validar sobre una copia de datos reales la transición desde las rutinas anteriores y los servicios externos configurados.
